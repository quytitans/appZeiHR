"""View By: admin xem tạm app dưới góc nhìn của 1 người (hoặc 1 nhân viên giả định của 1 nhóm). CHỈ XEM.

Frontend gửi header X-View-As kèm token của chính admin, get_current_user thay user trả về, nên MỌI quy tắc quyền
sẵn có tự áp dụng đúng như người đó đăng nhập - chức năng mới không phải làm gì thêm.
Mục đích là kiểm tra quyền, KHÔNG phải dùng app thay người đó: không cấp token của họ, không mở trang cá nhân của họ.
Không ghi được gì: chỉ nhận GET, và db.commit() của request bị đổi thành flush() (đóng phiên = hủy hết).
Dữ liệu của hệ thống cần ghi thật khi chỉ xem (vd bản PDF xem trước đã tạo trên Drive) thì dùng commit_system().
"""

import re
from urllib.parse import parse_qs

from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app.core.config import settings
from app.models.personnel import ApprovalLevel, Department, Employee, Position, PositionLevel
from app.models.user import Role, User

VIEW_AS_HEADER = "x-view-as"
# Frontend gặp mã này thì tự thoát chế độ xem (người được xem vừa bị khóa / xóa, admin mất quyền...)
VIEW_AS_INVALID = "VIEW_AS_INVALID"
VIEW_AS_READ_ONLY = "Đang ở chế độ View By nên chỉ xem được. Bấm Thoát ở đầu trang để thao tác."
VIEW_AS_NO_PERSONAL = "View By không mở thông tin cá nhân và mật khẩu của người được xem."
# Trang cá nhân (hồ sơ, đổi mật khẩu...) là của riêng người đó, không liên quan tới việc kiểm tra quyền
_PERSONAL_PATHS = (f"{settings.API_V1_PREFIX}/auth/me/profile",)

_INVALID = HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=VIEW_AS_INVALID)
_KEYS = {"user", "department", "position", "level"}


def is_view_as(db: Session) -> bool:
    return bool(db.info.get("view_as"))


def commit_system(db: Session) -> None:
    """Ghi thật kể cả khi đang View By. Chỉ gọi khi phiên không còn thay đổi nào khác đang chờ."""
    Session.commit(db)


def resolve_view_as(request: Request, db: Session, admin: User) -> User:
    """Header: "user=12", hoặc nhóm "department=3&position=5" / "department=3&level=staff"."""
    if admin.role != Role.SYSTEM_ADMIN:
        raise _INVALID
    if request.method not in ("GET", "HEAD"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=VIEW_AS_READ_ONLY)
    if request.url.path.rstrip("/") in _PERSONAL_PATHS:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=VIEW_AS_NO_PERSONAL)

    parts = {key: values[0] for key, values in parse_qs(request.headers[VIEW_AS_HEADER]).items()}
    if not parts or not parts.keys() <= _KEYS or ("user" in parts and len(parts) > 1):
        raise _INVALID
    target = _person(db, parts["user"]) if "user" in parts else _group_member(db, parts)

    db.info["view_as"] = True
    db.commit = db.flush
    return target


def _get(db: Session, model, raw_id: str):
    row = db.get(model, int(raw_id)) if re.fullmatch(r"\d{1,9}", raw_id) else None
    if row is None:
        raise _INVALID
    return row


def _person(db: Session, raw_id: str) -> User:
    user = _get(db, User, raw_id)
    if not user.is_active or user.role == Role.SYSTEM_ADMIN:
        raise _INVALID
    return user


def _group_member(db: Session, parts: dict[str, str]) -> User:
    """Nhân viên giả định, không có trong DB (id = 0 nên không khớp dữ liệu cá nhân của ai)."""
    department = _get(db, Department, parts["department"]) if "department" in parts else None
    position = _get(db, Position, parts["position"]) if "position" in parts else None
    if "level" in parts:
        if position is not None or parts["level"] not in {level.value for level in PositionLevel}:
            raise _INVALID
        position = Position(title="", level=PositionLevel(parts["level"]), approval_level=ApprovalLevel.STAFF)

    user = User(
        id=0, username="xem-thu", hashed_password="", role=Role.EMPLOYEE, is_active=True, must_change_password=False
    )
    employee = Employee(
        id=0,
        user_id=0,
        employee_code="",
        full_name="Nhân viên giả định",
        department_id=department.id if department else None,
        position_id=position.id if position else None,
    )
    # set_committed_value: gắn quan hệ mà không kéo 2 object này vào phiên DB
    set_committed_value(employee, "department", department)
    set_committed_value(employee, "position", position)
    set_committed_value(employee, "manager", None)
    set_committed_value(employee, "user", user)
    set_committed_value(user, "employee", employee)
    return user
