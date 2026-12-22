from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.personnel import ApprovalLevel, EmployeeStatus, Gender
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
    approval_level: ApprovalLevel = ApprovalLevel.STAFF


class PositionUpdate(PositionCreate):
    pass


class PositionOut(PositionCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int


# Phải khớp MARITAL_STATUS_LABELS ở frontend (src/types/personnel.ts)
MaritalStatus = Literal["single", "married", "divorced", "widowed"]


class EmployeeProfileFields(BaseModel):
    """Trường hồ sơ chuẩn ở Việt Nam - dùng chung cho tạo, sửa và trả về. Tất cả không bắt buộc."""

    permanent_address: str | None = None
    id_issue_date: date | None = None
    id_issue_place: str | None = Field(default=None, max_length=255)
    tax_code: str | None = Field(default=None, max_length=20)
    social_insurance_number: str | None = Field(default=None, max_length=20)
    bank_account_number: str | None = Field(default=None, max_length=30)
    bank_name: str | None = Field(default=None, max_length=255)
    education_level: str | None = Field(default=None, max_length=100)
    major: str | None = Field(default=None, max_length=255)
    marital_status: MaritalStatus | None = None
    dependents_count: int | None = Field(default=None, ge=0, le=50)


class EmployeeCreate(EmployeeProfileFields):
    """Form thêm mới hồ sơ nhân sự - SRS 3.1.2.A.

    Không nhận employee_code từ client: mã được backend tự sinh từ họ tên NGAY LÚC TẠO
    (form chỉ hiển thị bản xem trước) để tránh 2 người tạo cùng lúc bị cấp trùng mã - xem
    service.create_employee(). Tạm thời chỉ bắt buộc full_name; các trường còn lại (kể cả
    email, CCCD) chưa bắt buộc ở giai đoạn này.
    """

    full_name: str = Field(min_length=1, max_length=255)
    company_email: EmailStr | None = None
    national_id: str | None = Field(default=None, max_length=50)

    gender: Gender | None = None
    date_of_birth: date | None = None
    phone: str | None = None
    personal_email: str | None = None
    address: str | None = None
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None
    department_id: int | None = None
    position_id: int | None = None
    manager_id: int | None = None
    start_date: date | None = None

    # Chỉ dùng khi tạo tài khoản đăng nhập (company_email có giá trị) - xem
    # service.create_employee(). Không cho chọn SYSTEM_ADMIN qua form này.
    role: Role = Role.EMPLOYEE


class EmployeeUpdate(EmployeeProfileFields):
    """Sửa hồ sơ (chỉ admin). CHỈ cập nhật các trường client gửi lên (service dùng exclude_unset):
    sửa trên dòng chỉ gửi vài cột, không được xóa trắng các trường còn lại (quản lý trực tiếp,
    địa chỉ...). Gửi null = xóa giá trị trường đó (trừ họ tên, trạng thái)."""

    full_name: str | None = Field(default=None, max_length=255)
    company_email: EmailStr | None = None
    national_id: str | None = Field(default=None, max_length=50)
    gender: Gender | None = None
    date_of_birth: date | None = None
    phone: str | None = None
    personal_email: str | None = None
    address: str | None = None
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None
    department_id: int | None = None
    position_id: int | None = None
    manager_id: int | None = None
    start_date: date | None = None
    status: EmployeeStatus | None = None
    # Bắt buộc khi status = terminated (kiểm tra ở router vì phụ thuộc giá trị đang lưu)
    termination_date: date | None = None
    termination_reason: str | None = Field(default=None, max_length=2000)

    @field_validator("full_name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def _required_when_sent(self) -> "EmployeeUpdate":
        if "full_name" in self.model_fields_set and not self.full_name:
            raise ValueError("Họ tên không được để trống")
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


# Phải khớp DOCUMENT_TYPE_LABELS ở frontend (src/types/personnel.ts)
EmployeeDocumentType = Literal["employment_contract", "contract_appendix", "other"]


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
    company_email: str | None
    personal_email: str | None
    phone: str | None
    national_id: str | None
    gender: Gender | None
    date_of_birth: date | None
    address: str | None
    emergency_contact_name: str | None
    emergency_contact_phone: str | None
    department_id: int | None
    position_id: int | None
    manager_id: int | None
    start_date: date | None
    status: EmployeeStatus
    termination_date: date | None = None
    termination_reason: str | None = None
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
    viên tạo trước khi tính năng này có). Yêu cầu nhân viên đã có company_email."""

    role: Role = Role.EMPLOYEE


class EmployeeCodePreviewOut(BaseModel):
    employee_code: str


class EmployeeOptionOut(BaseModel):
    """1 dòng trong ô chọn nhân sự (vd Quản lý trực tiếp)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_code: str
    full_name: str
    account_email: str | None = None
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
    on_leave: int
    joined_this_month: int
    left_this_month: int


class EmployeePageOut(BaseModel):
    items: list[EmployeeOut]
    total: int
    page: int
    page_size: int
