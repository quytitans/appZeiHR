import enum

from sqlalchemy import Boolean, Enum, String, event, false, inspect
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base, TimestampMixin

# Admin chính (user giữ): duy nhất được thêm / sửa / xóa admin khác, không ai khóa / xóa / đổi tên được
PRIMARY_ADMIN_USERNAME = "admin"


class Role(str, enum.Enum):
    """4 vai trò người dùng theo SRS mục 2.1."""

    EMPLOYEE = "employee"
    LINE_MANAGER = "line_manager"
    HR_ADMIN = "hr_admin"
    SYSTEM_ADMIN = "system_admin"


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Tài khoản đăng nhập, KHÔNG phải email: nhân viên = mã NV tự sinh (vd "tambt", xem personnel/service.py);
    # tài khoản hệ thống đặt tay (vd admin)
    username: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.EMPLOYEE, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Tài khoản mới tạo dùng mật khẩu mặc định -> bắt buộc đổi ở lần đăng nhập đầu tiên.
    # Khi cờ bật, mọi API trừ /auth/me và /auth/change-password trả 403 (xem common/deps.py).
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )

    employee: Mapped["Employee"] = relationship(
        "Employee", back_populates="user", uselist=False
    )

    @property
    def is_primary_admin(self) -> bool:
        return self.username == PRIMARY_ADMIN_USERNAME and self.role == Role.SYSTEM_ADMIN


# Chốt cuối cho admin chính: chặn ngay lúc ghi DB, kể cả khi 1 API nào đó (sau này) quên kiểm tra
@event.listens_for(User, "before_update")
def _protect_primary_admin(_mapper, _connection, user: User) -> None:
    attrs = inspect(user).attrs
    username = attrs.username.history
    if PRIMARY_ADMIN_USERNAME not in (username.deleted or username.unchanged or ()):
        return
    locking = attrs.is_active.history.has_changes() and not user.is_active
    if locking or username.has_changes() or attrs.role.history.has_changes():
        raise ValueError("Không được khóa, đổi tên hay đổi vai trò tài khoản admin chính")


@event.listens_for(User, "before_delete")
def _keep_primary_admin(_mapper, _connection, user: User) -> None:
    if user.username == PRIMARY_ADMIN_USERNAME:
        raise ValueError("Không được xóa tài khoản admin chính")
