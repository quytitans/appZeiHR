from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.common import system_log
from app.common.view_as import VIEW_AS_HEADER, resolve_view_as
from app.core.config import settings
from app.core.security import decode_access_token, is_dev_switch
from app.db.session import get_db
from app.models.personnel import Employee
from app.models.user import Role, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_PREFIX}/auth/login")

CREDENTIALS_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Không thể xác thực thông tin đăng nhập",
    headers={"WWW-Authenticate": "Bearer"},
)


# Khi tài khoản đang bắt buộc đổi mật khẩu, chỉ 2 API này còn dùng được
PASSWORD_CHANGE_ALLOWED_PATHS = (
    f"{settings.API_V1_PREFIX}/auth/me",
    f"{settings.API_V1_PREFIX}/auth/change-password",
)
PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED"


def get_current_user(
    request: Request, token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    payload = decode_access_token(token)
    if payload is None or payload.get("sub") is None:
        raise CREDENTIALS_ERROR

    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise CREDENTIALS_ERROR
    system_log.set_user(user)
    request.state.dev_switch = is_dev_switch(payload)
    if (
        user.must_change_password
        and not request.state.dev_switch
        and request.url.path.rstrip("/") not in PASSWORD_CHANGE_ALLOWED_PATHS
    ):
        # Chặn ở backend, không chỉ ẩn giao diện: chưa đổi mật khẩu mặc định thì chưa dùng được gì
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=PASSWORD_CHANGE_REQUIRED)
    # Admin đang View By: từ đây mọi kiểm tra quyền tính theo người được xem (nhật ký lỗi vẫn ghi tên admin)
    request.state.view_as = bool(request.headers.get(VIEW_AS_HEADER))
    return resolve_view_as(request, db, user) if request.state.view_as else user


def require_roles(*allowed_roles: Role):
    """Dependency factory áp RBAC theo bảng phân quyền SRS mục 2.1."""

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không có quyền thực hiện thao tác này",
            )
        return current_user

    return _checker


def require_primary_admin(current_user: User = Depends(get_current_user)) -> User:
    """Chỉ admin chính (PRIMARY_ADMIN_USERNAME) - dùng cho quản lý các admin khác."""
    if not current_user.is_primary_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ admin chính được quản lý các tài khoản admin"
        )
    return current_user


def get_current_employee(current_user: User = Depends(get_current_user)) -> Employee:
    """Hồ sơ nhân viên gắn với tài khoản đang đăng nhập - dùng cho thao tác "của tôi"
    (tạo đơn nghỉ, duyệt đơn...). Tài khoản hệ thống như admin không có hồ sơ."""
    if current_user.employee is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tài khoản chưa liên kết hồ sơ nhân viên",
        )
    return current_user.employee
