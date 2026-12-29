from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.personnel import ApprovalLevel, Employee
from app.models.user import Role
from app.modules.attendance.service import approval_level_of
from app.modules.personnel.schemas import EmployeeOut


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: Role
    is_active: bool
    must_change_password: bool = False
    employee: "MyEmployeeOut | None" = None


class MyEmployeeOut(BaseModel):
    """Hồ sơ nhân viên của tài khoản đang đăng nhập (None với tài khoản hệ thống)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_code: str
    full_name: str
    # Tên chức danh, hiện cạnh ảnh đại diện trên đầu trang
    position_title: str | None = None
    approval_level: ApprovalLevel
    avatar_version: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _approval_level_from_position(cls, data):
        if isinstance(data, Employee):
            return {
                "id": data.id,
                "employee_code": data.employee_code,
                "full_name": data.full_name,
                "position_title": data.position.title if data.position else None,
                "approval_level": approval_level_of(data),
                "avatar_version": data.avatar_version,
            }
        return data


UserOut.model_rebuild()


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=1, max_length=72)  # bcrypt chỉ dùng 72 byte đầu
    confirm_password: str = Field(min_length=1, max_length=72)


class PersonBriefOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_code: str
    full_name: str


class MyProfileOut(BaseModel):
    """Trang cá nhân: tài khoản + hồ sơ nhân viên của chính người đăng nhập."""

    username: str
    role: Role
    # Admin chính: trang cá nhân có thêm mục Quản lý admin
    is_primary_admin: bool = False
    # None với tài khoản hệ thống không gắn hồ sơ nhân viên (vd admin seed)
    employee: EmployeeOut | None = None
    manager: PersonBriefOut | None = None
    approval_level: ApprovalLevel | None = None
