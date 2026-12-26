import re
import unicodedata
from datetime import date, datetime
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator
from pydantic_core import PydanticCustomError

from app.common.dates import today_vn
from app.models.personnel import ApprovalLevel, EmployeeStatus, Gender, PositionLevel
from app.models.user import Role


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    code: str = Field(min_length=1, max_length=50)


class DepartmentUpdate(DepartmentCreate):
    pass


class DepartmentOut(DepartmentCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int


class PositionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    # Bắt buộc chọn: Zei Level của nhân viên lấy theo chức danh
    level: PositionLevel
    approval_level: ApprovalLevel = ApprovalLevel.STAFF


class PositionUpdate(PositionCreate):
    pass


class PositionOut(PositionCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int


# Vai trò gán được cho nhân viên; system_admin chỉ cấp tay
AssignableRole = Literal[Role.EMPLOYEE, Role.LINE_MANAGER, Role.HR_ADMIN]

# Phải khớp các bảng nhãn cùng tên ở frontend (src/types/personnel.ts)
ProbationStatus = Literal["in_progress", "passed", "failed"]
SignedStatus = Literal["signed", "unsigned"]
SocialInsuranceStatus = Literal["active", "inactive"]
RecordStatus = Literal["complete", "missing"]  # Đủ / Thiếu

MAX_EXTRA_RECORDS = 30


class ExtraRecord(BaseModel):
    """1 dòng giấy tờ HR tự thêm trong bảng Hồ sơ giấy tờ (Employee.hs_extra)."""

    name: str = Field(max_length=100)
    status: RecordStatus | None = None

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("Tên giấy tờ không được để trống")
        return value


class EmployeeProfileFields(BaseModel):
    """Trường hồ sơ dùng chung cho tạo, sửa và trả về - theo file danh sách nhân sự của công ty.
    Các trường ở đây không bắt buộc, trừ permanent_address (EMPLOYEE_REQUIRED_FIELDS)."""

    # Email liên hệ, không dùng để đăng nhập. Chỉ kiểm tra dạng x@y.z
    email: str | None = Field(default=None, max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    permanent_address: str | None = None
    id_issue_date: date | None = None
    id_issue_place: str | None = Field(default=None, max_length=255)
    bank_account_number: str | None = Field(default=None, max_length=30)
    bank_name: str | None = Field(default=None, max_length=255)
    major: str | None = Field(default=None, max_length=255)
    facebook_url: str | None = Field(default=None, max_length=500)

    probation_days: int | None = Field(default=None, ge=0, le=3650)
    probation_end_date: date | None = None
    probation_status: ProbationStatus | None = None
    probation_contract_status: SignedStatus | None = None

    contract_signed_date: date | None = None
    contract_number: str | None = Field(default=None, max_length=50)
    contract_renewal_date: date | None = None
    last_salary_raise_date: date | None = None
    current_salary: int | None = Field(default=None, ge=0, le=1_000_000_000_000)
    social_insurance_status: SocialInsuranceStatus | None = None
    social_insurance_start_date: date | None = None

    hs_national_id: RecordStatus | None = None
    hs_resume: RecordStatus | None = None
    hs_health_certificate: RecordStatus | None = None
    hs_degree: RecordStatus | None = None
    hs_birth_certificate: RecordStatus | None = None
    hs_residence: RecordStatus | None = None
    hs_job_application: RecordStatus | None = None
    hs_extra: list[ExtraRecord] | None = Field(default=None, max_length=MAX_EXTRA_RECORDS)

    notes: str | None = Field(default=None, max_length=5000)
    records_note: str | None = Field(default=None, max_length=5000)
    records_url: str | None = Field(default=None, max_length=500, pattern=r"^https?://\S+$")

    @field_validator("hs_extra")
    @classmethod
    def _unique_extra_records(cls, value: list[ExtraRecord] | None) -> list[ExtraRecord] | None:
        names = [record.name.casefold() for record in value or []]
        if len(names) != len(set(names)):
            raise ValueError("Tên giấy tờ bị trùng")
        return value or None


# ---------- Trường bắt buộc của hồ sơ nhân sự (user chốt) ----------
# Dùng chung cho form thêm / sửa và nhập từ file. Sửa quy tắc thì sửa cả frontend:
# src/features/personnel/employeeValidation.ts. Zei Level cũng bắt buộc nhưng lấy theo chức danh (Position.level).
EMPLOYEE_REQUIRED_FIELDS = {
    "department_id": "Phòng ban / Team",
    "full_name": "Họ và tên",
    "position_id": "Chức danh",
    "gender": "Giới tính",
    "date_of_birth": "Ngày sinh",
    "phone": "Số điện thoại",
    "national_id": "CCCD",
    "permanent_address": "Quê quán/Địa chỉ",
}
MIN_BIRTH_YEAR = 1930
MIN_AGE = 15  # tuổi lao động tối thiểu, để bắt lỗi gõ nhầm năm sinh


def normalize_phone(phone: str | None) -> str | None:
    """Dạng chuẩn để so trùng: bỏ khoảng trắng, dấu chấm..., đổi +84 / 84 thành 0."""
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 11 and digits.startswith("84"):
        digits = "0" + digits[2:]
    return digits or None


def is_valid_phone(phone: str | None) -> bool:
    return phone is not None and re.fullmatch(r"0\d{9}", phone) is not None


def check_required_field(field: str, value: object) -> object:
    """Kiểm tra 1 trường bắt buộc, trả về giá trị đã chuẩn hóa. Trống / sai -> ValueError với câu báo cho người dùng."""
    if type(value) is str:  # không đụng Enum (Gender cũng là str)
        value = " ".join(unicodedata.normalize("NFC", value).split())
    if value is None or value == "":
        raise ValueError(f"Thiếu {EMPLOYEE_REQUIRED_FIELDS[field]}")
    if field == "full_name" and (not any(c.isalpha() for c in value) or any(c.isdigit() for c in value)):
        raise ValueError(f"Họ và tên không hợp lệ: {value}")
    if field == "date_of_birth":
        today = today_vn()
        age = today.year - value.year - ((today.month, today.day) < (value.month, value.day))
        if value.year < MIN_BIRTH_YEAR or age < MIN_AGE:
            raise ValueError(f"Ngày sinh không hợp lệ: {value:%d/%m/%Y} (phải từ năm {MIN_BIRTH_YEAR} và đủ {MIN_AGE} tuổi)")
    if field == "phone":
        phone = normalize_phone(value) if re.fullmatch(r"[\d\s.()+\-]+", value) else None
        if not is_valid_phone(phone):
            raise ValueError(f"Số điện thoại không hợp lệ: {value} (cần 10 số, bắt đầu bằng 0)")
        return phone
    if field == "national_id":
        number = re.sub(r"[\s.\-]", "", value)
        if not re.fullmatch(r"[0-9]{9}|[0-9]{12}", number):
            raise ValueError(f"CCCD không hợp lệ: {value} (cần 12 số, hoặc 9 số với CMND cũ)")
        return number
    return value


def _check_required(value: object, info: ValidationInfo) -> object:
    try:
        return check_required_field(info.field_name, value)
    except ValueError as exc:
        # Mã lỗi riêng để frontend hiện nguyên câu, không kèm tên trường tiếng Anh (lib/errors.ts)
        raise PydanticCustomError("employee_field", "{message}", {"message": str(exc)}) from exc


class EmployeeDraft(EmployeeProfileFields):
    """Hồ sơ mới CHƯA kiểm tra trường bắt buộc - chỉ script seed dữ liệu có sẵn của công ty dùng trực tiếp
    (người cũ còn thiếu vài mục vẫn phải vào được). API luôn dùng EmployeeCreate.

    Form thêm mới hồ sơ nhân sự - SRS 3.1.2.A.

    Không nhận employee_code từ client: mã được backend tự sinh từ họ tên NGAY LÚC TẠO
    (form chỉ hiển thị bản xem trước) để tránh 2 người tạo cùng lúc bị cấp trùng mã - xem
    service.create_employee().
    """

    full_name: str = Field(default="", max_length=255)
    national_id: str | None = Field(default=None, max_length=50)

    gender: Gender | None = None
    date_of_birth: date | None = None
    phone: str | None = None
    department_id: int | None = None
    position_id: int | None = None
    manager_id: int | None = None
    start_date: date | None = None
    # Chỉ phân biệt nghỉ việc / còn làm; "đang thử việc" tự tính (Employee.work_status), gửi lên coi như còn làm
    status: EmployeeStatus = EmployeeStatus.ACTIVE
    # Chỉ lưu khi status = terminated
    termination_date: date | None = None
    termination_reason: str | None = Field(default=None, max_length=2000)

    # Vai trò của tài khoản đăng nhập tự tạo kèm hồ sơ (xem service.create_employee)
    role: AssignableRole = Role.EMPLOYEE

    @field_validator("full_name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        return value.strip()


class EmployeeCreate(EmployeeDraft):
    """Thêm hồ sơ qua form hoặc nhập từ file: phải đủ và đúng mọi trường trong EMPLOYEE_REQUIRED_FIELDS."""

    model_config = ConfigDict(validate_default=True)  # trường không gửi lên cũng bị báo thiếu

    _required = field_validator(*EMPLOYEE_REQUIRED_FIELDS)(_check_required)


class EmployeeAttachmentLink(BaseModel):
    """1 link Google Drive (file hoặc thư mục) trong file nhập."""

    doc_type: Literal["probation_contract", "employment_contract", "confidentiality", "profile"]
    label: str = Field(max_length=100)  # tên cột, để báo lỗi
    drive_id: str = Field(pattern=r"^[A-Za-z0-9_-]{10,100}$")


class EmployeeImportFilesIn(BaseModel):
    links: list[EmployeeAttachmentLink] = Field(default=[], max_length=10)
    # Bổ sung cho người đã có: chỉ ghi khi hồ sơ đang trống
    records_url: str | None = Field(default=None, max_length=500, pattern=r"^https?://\S+$")


class EmployeeImportFiles(BaseModel):
    attached: int  # số file vừa gắn
    existing: int  # đã có sẵn trong hồ sơ
    failed: list[str]  # thử lại được
    skipped: list[str]  # không hỗ trợ


class EmployeeImportRow(EmployeeProfileFields):
    """1 người trong file nhập (đã chuẩn hóa ở bước xem trước, trình duyệt gửi lại nguyên vẹn để ghi).
    Trường bắt buộc kiểm tra lúc ghi (importer.import_row): người đã có trong hệ thống thì không cần đủ."""

    full_name: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=30)
    national_id: str | None = Field(default=None, max_length=50)
    gender: Gender | None = None
    date_of_birth: date | None = None
    start_date: date | None = None
    status: EmployeeStatus = EmployeeStatus.ACTIVE
    termination_date: date | None = None
    termination_reason: str | None = Field(default=None, max_length=2000)
    department_id: int | None = None
    position_title: str | None = Field(default=None, max_length=255)
    # Chỉ dùng khi phải tạo chức danh mới; chức danh đã có thì theo cấu hình của chức danh
    position_level: PositionLevel | None = None


class EmployeeImportField(BaseModel):
    field: str
    label: str
    required: bool


class EmployeeImportColumn(BaseModel):
    index: int
    letter: str  # A, B, ... AR như trong Excel
    title: str  # "" = cột không có tên
    samples: list[str]


class EmployeeImportColumns(BaseModel):
    """Bước ghép cột: các trường nhân sự, các cột có trong file và cách ghép tự động (None = chưa ghép được)."""

    sheets: list[str]
    sheet: str
    fields: list[EmployeeImportField]
    columns: list[EmployeeImportColumn]
    mapping: dict[str, int | None]


class EmployeeImportPreviewRow(BaseModel):
    row_number: int  # số dòng trong file Excel
    status: Literal["new", "exists", "error"]
    message: str | None = None  # lý do bỏ qua / lỗi
    warnings: list[str] = []
    full_name: str
    phone: str | None = None
    national_id: str | None = None
    department: str | None = None
    position: str | None = None
    position_level: PositionLevel | None = None
    data: EmployeeImportRow | None = None  # có khi status = new, hoặc exists và biết rõ là ai
    links: list[EmployeeAttachmentLink] = []  # link file đính kèm
    employee_id: int | None = None  # người đã có (status = exists), để bổ sung file còn thiếu


class EmployeeImportProblem(BaseModel):
    """1 lý do lỗi và các dòng trong file gặp lý do đó."""

    message: str
    row_numbers: list[int]


class EmployeeImportPreview(BaseModel):
    rows: list[EmployeeImportPreviewRow]
    problems: list[EmployeeImportProblem]  # lý do lỗi gom lại, nhiều dòng gặp nhất đứng trước
    new_positions: list[str]  # chức danh chưa có, sẽ được tạo khi nhập


class EmployeeImportResult(BaseModel):
    created: bool  # False = đã có người trùng, không ghi gì
    employee_id: int | None = None
    employee_code: str | None = None
    message: str | None = None


class EmployeeUpdate(EmployeeProfileFields):
    """Sửa hồ sơ (chỉ admin). CHỈ cập nhật các trường client gửi lên (service dùng exclude_unset):
    sửa trên dòng chỉ gửi vài cột, không được xóa trắng các trường còn lại (quản lý trực tiếp,
    địa chỉ...). Gửi null = xóa giá trị trường đó, trừ trạng thái và các trường bắt buộc (EMPLOYEE_REQUIRED_FIELDS)."""

    full_name: str | None = Field(default=None, max_length=255)
    national_id: str | None = Field(default=None, max_length=50)
    gender: Gender | None = None
    date_of_birth: date | None = None
    phone: str | None = None
    department_id: int | None = None
    position_id: int | None = None
    manager_id: int | None = None
    start_date: date | None = None
    status: EmployeeStatus | None = None
    # Chỉ lưu khi status = terminated (router xóa khi quay lại làm việc)
    termination_date: date | None = None
    termination_reason: str | None = Field(default=None, max_length=2000)

    # Chỉ chạy với trường client gửi lên
    _required = field_validator(*EMPLOYEE_REQUIRED_FIELDS)(_check_required)

    @model_validator(mode="after")
    def _required_when_sent(self) -> "EmployeeUpdate":
        if "status" in self.model_fields_set and self.status is None:
            raise ValueError("Trạng thái không được để trống")
        return self


class DepartmentBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str


class PositionBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    level: PositionLevel


# Phải khớp DOCUMENT_TYPE_LABELS ở frontend (src/types/personnel.ts)
EmployeeDocumentType = Literal[
    "probation_contract",  # HĐ thử việc
    "employment_contract",  # HĐLĐ
    "confidentiality",  # Cam kết/bảo mật
    "profile",  # Link hồ sơ
    "contract_appendix",
    "other",
]


class EmployeeDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    doc_type: str
    file_name: str
    file_size: int | None = None
    uploaded_at: datetime


class EmployeeOut(EmployeeProfileFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_code: str
    full_name: str
    phone: str | None
    national_id: str | None
    gender: Gender | None
    date_of_birth: date | None
    department_id: int | None
    position_id: int | None
    manager_id: int | None
    start_date: date | None
    # Trạng thái hiển thị (đã tính thử việc), không phải cột status thô
    status: EmployeeStatus = Field(validation_alias=AliasChoices("work_status", "status"))
    probation_overdue: bool = False
    termination_date: date | None = None
    termination_reason: str | None = None
    # Tài khoản đăng nhập (= mã NV); None = chưa có tài khoản
    username: str | None = None
    # None = chưa có tài khoản đăng nhập liên kết - frontend dùng để hiện nút "Tạo tài khoản"
    user_id: int | None
    # Tài khoản còn mở không (None = chưa có tài khoản); tự khóa khi nghỉ việc
    account_active: bool | None = None
    # None = chưa có ảnh đại diện; đổi khi đổi ảnh (gắn vào URL ảnh để bỏ cache cũ)
    avatar_version: str | None = None
    document_count: int = 0

    department: DepartmentBrief | None = None
    position: PositionBrief | None = None
    contract_document: EmployeeDocumentOut | None = None
    documents: list[EmployeeDocumentOut] = []


class EmployeeCreateResult(EmployeeOut):
    """Response của POST /employees và POST /employees/{id}/account. temp_password chỉ
    xuất hiện đúng 1 lần ở đây (không lưu plaintext, không trả lại ở bất kỳ GET nào) - HR
    phải copy ngay và gửi cho nhân viên."""

    temp_password: str | None = None


class AdminSetPasswordIn(BaseModel):
    """Admin đặt mật khẩu mới cho tài khoản của nhân viên - không cần mật khẩu cũ."""

    new_password: str = Field(min_length=1, max_length=72)
    confirm_password: str = Field(min_length=1, max_length=72)
    # Mặc định bắt người dùng đổi lại ở lần đăng nhập tới (admin không nên biết mật khẩu lâu dài)
    require_change: bool = True


class CreateAccountPayload(BaseModel):
    """Tạo tài khoản đăng nhập cho nhân viên đã tồn tại nhưng chưa có account (vd nhân
    viên tạo trước khi tính năng này có)."""

    role: AssignableRole = Role.EMPLOYEE


class EmployeeCodePreviewOut(BaseModel):
    employee_code: str


class EmployeeOptionOut(BaseModel):
    """1 dòng trong ô chọn nhân sự (vd Quản lý trực tiếp)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_code: str
    full_name: str
    username: str | None = None
    position_title: str | None = None


class AccountActiveIn(BaseModel):
    is_active: bool


class DefaultPasswordOut(BaseModel):
    password: str


class PersonnelPermissionsOut(BaseModel):
    """Quyền của người đang đăng nhập trong Hồ sơ nhân sự - frontend ẩn/hiện nút theo đây."""

    can_view_detail: bool
    can_view_files: bool
    can_export: bool
    can_manage: bool  # HR + admin: thêm nhân viên, upload file, tạo tài khoản
    is_admin: bool  # sửa hồ sơ, khóa tài khoản, đặt mật khẩu, phân quyền


class EmployeeStatsOut(BaseModel):
    total: int
    active: int
    probation: int
    # Trong số đang thử việc: đã qua ngày hết thử việc mà chưa có kết quả
    probation_overdue: int
    joined_this_month: int
    terminated: int  # mọi người đã nghỉ việc, không giới hạn thời gian


class EmployeePageOut(BaseModel):
    items: list[EmployeeOut]
    total: int
    page: int
    page_size: int
