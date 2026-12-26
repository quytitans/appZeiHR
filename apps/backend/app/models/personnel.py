import enum
from datetime import date, datetime

from sqlalchemy import JSON, BigInteger, Date, DateTime, Enum, ForeignKey, SmallInteger, String, Text, and_, case, func, or_
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.common.dates import today_vn
from app.db.base_class import Base, TimestampMixin


class ApprovalLevel(str, enum.Enum):
    """Cấp duyệt gắn theo Chức vụ, quyết định luồng duyệt đơn nghỉ phép."""

    STAFF = "staff"
    DEPARTMENT_HEAD = "department_head"
    DIRECTOR = "director"
    CEO = "ceo"


class PositionLevel(str, enum.Enum):
    """Zei Level (tên hiển thị mọi nơi) của Chức danh, chỉ để hiển thị / lọc - KHÔNG quyết định luồng duyệt đơn (đó là ApprovalLevel).
    Khai từ thấp đến cao: MySQL sắp xếp cột ENUM theo đúng thứ tự khai này."""

    STAFF = "staff"
    TEAM_LEAD = "team_lead"
    DEPARTMENT_HEAD = "department_head"
    DIRECTOR = "director"
    CEO = "ceo"


class EmployeeStatus(str, enum.Enum):
    """Cột employees.status chỉ lưu ACTIVE (còn làm) hoặc TERMINATED. PROBATION KHÔNG lưu mà tự tính từ thông tin
    thử việc - đọc trạng thái hiển thị qua Employee.work_status / work_status_clause()."""

    ACTIVE = "active"
    PROBATION = "probation"
    TERMINATED = "terminated"


class Gender(str, enum.Enum):
    MALE = "male"
    FEMALE = "female"
    OTHER = "other"


class Department(TimestampMixin, Base):
    __tablename__ = "departments"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)

    employees: Mapped[list["Employee"]] = relationship(
        "Employee", back_populates="department", foreign_keys="Employee.department_id"
    )


class Position(TimestampMixin, Base):
    __tablename__ = "positions"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    # KHÔNG còn dùng ở app: Zei Level chọn riêng cho từng nhân viên (Employee.level). Chỉ giữ lại để không mất dữ liệu cũ
    level: Mapped[PositionLevel] = mapped_column(
        Enum(PositionLevel), default=PositionLevel.STAFF, server_default=PositionLevel.STAFF.name, nullable=False
    )
    # Cấp trong luồng duyệt đơn (độc lập với role RBAC) - xem app/modules/attendance/service.py
    approval_level: Mapped[ApprovalLevel] = mapped_column(
        Enum(ApprovalLevel), default=ApprovalLevel.STAFF, server_default=ApprovalLevel.STAFF.name, nullable=False
    )

    employees: Mapped[list["Employee"]] = relationship(
        "Employee", back_populates="position", foreign_keys="Employee.position_id"
    )


class Employee(TimestampMixin, Base):
    """Hồ sơ nhân sự - SRS mục 3.1."""

    __tablename__ = "employees"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), unique=True, nullable=True
    )

    # Mã định danh nhân viên duy nhất (SRS 3.1.2.A) - dùng cho duplicate check khi tạo mới
    employee_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)

    # Các cột personal_email, address, emergency_contact_*, tax_code, social_insurance_number, education_level,
    # marital_status, dependents_count KHÔNG còn dùng ở app (không có trong file nhân sự công ty) - chỉ giữ lại
    # để không mất dữ liệu cũ.

    # Thông tin cá nhân
    # "" = chưa nhập (chưa bắt buộc trường nào)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    gender: Mapped[Gender | None] = mapped_column(Enum(Gender), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    personal_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Email liên hệ (gmail...), không bắt buộc, KHÔNG dùng để đăng nhập
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Chỗ ở hiện tại
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Quê quán/Địa chỉ
    permanent_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    national_id: Mapped[str | None] = mapped_column(String(50), unique=True, nullable=True)
    id_issue_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    id_issue_place: Mapped[str | None] = mapped_column(String(255), nullable=True)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)

    # Thuế, bảo hiểm, ngân hàng (trả lương)
    tax_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    social_insurance_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    bank_account_number: Mapped[str | None] = mapped_column(String(30), nullable=True)
    bank_name: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Học vấn, gia đình. marital_status: single | married | divorced | widowed (MaritalStatus ở schemas)
    education_level: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Chuyên môn nghiệp vụ
    major: Mapped[str | None] = mapped_column(String(255), nullable=True)
    marital_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Số người phụ thuộc đăng ký giảm trừ gia cảnh
    dependents_count: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)

    facebook_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # Thử việc. probation_status: in_progress | passed | failed; probation_contract_status: signed | unsigned
    # (ProbationStatus / SignedStatus ở schemas)
    probation_days: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    probation_end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    probation_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    probation_contract_status: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # Hợp đồng lao động, lương (VND), BHXH. social_insurance_status: active | inactive
    contract_signed_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    contract_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    contract_renewal_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_salary_raise_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    current_salary: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    social_insurance_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    social_insurance_start_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    # Bảng kiểm hồ sơ giấy (các cột "HS - ..."): complete = Đủ | missing = Thiếu | NULL = chưa chọn
    hs_national_id: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hs_resume: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hs_health_certificate: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hs_degree: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hs_birth_certificate: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hs_residence: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hs_job_application: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Giấy tờ HR tự thêm ngoài 7 loại trên, riêng từng nhân viên: [{"name": ..., "status": complete|missing|null}]
    hs_extra: Mapped[list[dict] | None] = mapped_column(JSON(none_as_null=True), nullable=True)

    # Link hồ sơ: thư mục hồ sơ gốc trên Drive của HR (file bên trong được sao chép vào documents khi nhập từ Excel)
    records_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # Ghi chú nội bộ của HR (chỉ người có quyền xem chi tiết thấy, chính nhân viên không thấy):
    # notes = cột "Ghi chú", records_note = cột "Note" cạnh phần hồ sơ
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    records_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Ảnh đại diện: tên file ảnh đã nén rất nhỏ, lưu trên server ở settings.AVATAR_DIR (ngoại lệ duy nhất
    # được user duyệt lưu file trên server; thư mục này KHÔNG public, xem qua API có đăng nhập)
    avatar_file: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # Thông tin công việc
    department_id: Mapped[int | None] = mapped_column(
        ForeignKey("departments.id"), nullable=True
    )
    position_id: Mapped[int | None] = mapped_column(ForeignKey("positions.id"), nullable=True)
    # Zei Level: người nhập chọn cho từng nhân viên, bắt buộc ở form và nhập từ file (EMPLOYEE_REQUIRED_FIELDS)
    level: Mapped[PositionLevel | None] = mapped_column(Enum(PositionLevel), nullable=True)
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[EmployeeStatus] = mapped_column(
        Enum(EmployeeStatus), default=EmployeeStatus.ACTIVE, nullable=False
    )
    # Chỉ có ý nghĩa khi status = TERMINATED (không bắt buộc), xóa khi quay lại làm việc
    termination_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    termination_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    user: Mapped["User"] = relationship("User", back_populates="employee")
    department: Mapped["Department | None"] = relationship(
        "Department", back_populates="employees", foreign_keys=[department_id]
    )
    position: Mapped["Position | None"] = relationship(
        "Position", back_populates="employees", foreign_keys=[position_id]
    )
    manager: Mapped["Employee | None"] = relationship(
        "Employee", remote_side=[id], foreign_keys=[manager_id]
    )
    # Mới nhất lên đầu - thứ tự hiển thị danh sách tài liệu ở frontend
    documents: Mapped[list["EmployeeDocument"]] = relationship(
        "EmployeeDocument",
        back_populates="employee",
        cascade="all, delete-orphan",
        order_by=lambda: (EmployeeDocument.uploaded_at.desc(), EmployeeDocument.id.desc()),
    )
    employment_history: Mapped[list["EmploymentHistory"]] = relationship(
        "EmploymentHistory", back_populates="employee", cascade="all, delete-orphan"
    )

    @property
    def on_probation(self) -> bool:
        """Đang thử việc hay không. on_probation_clause() là bản SQL của cùng quy tắc - sửa thì sửa cả 2 (và
        isOnProbation ở frontend src/types/personnel.ts):
        - Đã nghỉ việc -> không.
        - Có chọn Trạng thái thử việc -> theo đó: "Đang thử việc" là có, "Đạt" / "Không đạt" là không.
        - Chưa chọn -> có, khi CHƯA ký HĐLĐ và có thông tin thử việc (số ngày > 0; không nhập số ngày thì xét
          ngày hết thử việc hoặc đã ký HĐ thử việc). Quá ngày hết thử việc mà chưa có kết quả vẫn là đang thử
          việc - xem probation_overdue."""
        if self.status == EmployeeStatus.TERMINATED:
            return False
        if self.probation_status is not None:
            return self.probation_status == "in_progress"
        if self.contract_signed_date is not None:
            return False
        if self.probation_days is not None:
            return self.probation_days > 0
        return self.probation_end_date is not None or self.probation_contract_status == "signed"

    @property
    def probation_overdue(self) -> bool:
        """Đang thử việc nhưng đã qua ngày hết thử việc (cần chốt Đạt / Không đạt)."""
        return self.on_probation and self.probation_end_date is not None and self.probation_end_date < today_vn()

    @property
    def work_status(self) -> EmployeeStatus:
        """Trạng thái NS hiển thị: đang làm việc / đang thử việc / đã nghỉ việc."""
        return EmployeeStatus.PROBATION if self.on_probation else self.status

    @property
    def document_count(self) -> int:
        return len(self.documents)

    @property
    def account_active(self) -> bool | None:
        """Tài khoản đăng nhập còn mở không; None = chưa có tài khoản."""
        return self.user.is_active if self.user is not None else None

    @property
    def position_title(self) -> str | None:
        return self.position.title if self.position is not None else None

    @property
    def username(self) -> str | None:
        """Tài khoản đăng nhập gắn với hồ sơ (None = chưa có tài khoản)."""
        return self.user.username if self.user is not None else None

    @property
    def avatar_version(self) -> str | None:
        """Đổi mỗi khi đổi ảnh - frontend gắn vào URL để trình duyệt không dùng ảnh cũ trong cache."""
        return self.avatar_file.removesuffix(".jpg")[-10:] if self.avatar_file else None

    @property
    def contract_document(self) -> "EmployeeDocument | None":
        """Bản hợp đồng lao động mới nhất đính kèm hồ sơ (SRS 3.1.2.D).

        Giá trị "employment_contract" phải khớp EmployeeDocumentType ở
        app/modules/personnel/schemas.py.
        """
        contract_docs = [d for d in self.documents if d.doc_type == "employment_contract"]
        if not contract_docs:
            return None
        return max(contract_docs, key=lambda d: d.uploaded_at)


def on_probation_clause():
    """Bản SQL của Employee.on_probation."""
    inferred = and_(
        Employee.probation_status.is_(None),
        Employee.contract_signed_date.is_(None),
        or_(
            Employee.probation_days > 0,
            and_(
                Employee.probation_days.is_(None),
                or_(Employee.probation_end_date.is_not(None), Employee.probation_contract_status == "signed"),
            ),
        ),
    )
    # coalesce: so sánh với NULL ra NULL, NOT(NULL) sẽ làm mất dòng khi lọc "đang làm việc"
    matched = func.coalesce(or_(Employee.probation_status == "in_progress", inferred), False)
    return and_(Employee.status != EmployeeStatus.TERMINATED, matched)


def work_status_clause():
    """Bản SQL của Employee.work_status, trả giá trị của EmployeeStatus (chuỗi)."""
    return case(
        (Employee.status == EmployeeStatus.TERMINATED, EmployeeStatus.TERMINATED.value),
        (on_probation_clause(), EmployeeStatus.PROBATION.value),
        else_=EmployeeStatus.ACTIVE.value,
    )


class EmployeeDocument(Base):
    """Tài liệu đính kèm: giấy tờ tùy thân, bằng cấp, chứng chỉ..."""

    __tablename__ = "employee_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), nullable=False)
    doc_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    # File mới lưu riêng tư trên Google Drive (drive_file_id, file_url = ""). File cũ trên đĩa: file_url /files/...
    file_url: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    drive_file_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Bản PDF xem trước của Word/Excel/PowerPoint, lưu trên Drive - xóa cùng file gốc
    preview_drive_file_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    file_size: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    employee: Mapped["Employee"] = relationship("Employee", back_populates="documents")


class EmploymentHistory(Base):
    """Lịch sử thay đổi vị trí/chức vụ/phòng ban."""

    __tablename__ = "employment_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), nullable=False)
    department_id: Mapped[int | None] = mapped_column(
        ForeignKey("departments.id"), nullable=True
    )
    position_id: Mapped[int | None] = mapped_column(ForeignKey("positions.id"), nullable=True)
    changed_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    note: Mapped[str | None] = mapped_column(Text, nullable=True)

    employee: Mapped["Employee"] = relationship("Employee", back_populates="employment_history")


class EmployeeCodeRegistry(Base):
    """Sổ đăng ký mọi mã nhân viên ĐÃ TỪNG được cấp - chỉ thêm, không bao giờ xoá.

    Khi xoá/nghỉ việc nhân viên, mã vẫn nằm ở đây nên không bị cấp lại cho người khác
    (vd longdv đã dùng thì người mới trùng tên viết tắt nhận longdv1) - xem
    service.generate_employee_code().
    """

    __tablename__ = "employee_code_registry"

    code: Mapped[str] = mapped_column(String(50), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
