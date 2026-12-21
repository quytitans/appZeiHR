"""Mẫu "Phân quyền xem theo chức danh / tài khoản" dùng chung (xem CLAUDE.md mục cùng tên).

Quy tắc DUY NHẤT, mọi nơi đều gọi `user_can_view`:
- is_blocked=True -> không ai xem được, kể cả có tên trong chức danh/tài khoản bên dưới
  (nút "Chặn tất cả" riêng trong popup Phân quyền - ưu tiên cao hơn danh sách allow-list).
- Cả 2 danh sách (chức danh, tài khoản) trống -> tất cả được xem (mặc định).
- Có chọn -> xem được khi chức danh của hồ sơ nhân viên gắn với tài khoản nằm trong danh sách
  chức danh HOẶC tài khoản nằm trong danh sách tài khoản.
- Vai trò trong ACCESS_ADMIN_ROLES luôn xem được (kể cả khi is_blocked=True) và là vai trò duy
  nhất được cấu hình.
"""

from collections.abc import Iterable

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.access import module_access_positions, module_access_users, module_blocks
from app.models.user import Role, User

ACCESS_ADMIN_ROLES = (Role.SYSTEM_ADMIN,)

# Mã các chức năng chính ở trang chủ - PHẢI khớp `key` trong apps/frontend/src/config/modules.ts
MODULE_KEYS = (
    "personnel",
    "benefits",
    "attendance",
    "assets",
    "documents",
    "training",
    "users",
    "master-data",
)


# Quyền phụ trong Tài liệu văn bản ban hành. Lưu chung bảng module_access_* nhưng không phải chức năng
# chính ở trang chủ, và mặc định khác: chưa chọn ai = CHỈ admin (xem has_admin_default_access).
DOCUMENT_ARCHIVE_KEY = "documents-archive"  # xem Lưu trữ (thùng rác)
DOCUMENT_UPLOAD_KEY = "documents-upload"  # upload tài liệu
ADMIN_DEFAULT_KEYS = (DOCUMENT_ARCHIVE_KEY, DOCUMENT_UPLOAD_KEY)


def is_access_admin(user: User) -> bool:
    return user.role in ACCESS_ADMIN_ROLES


def user_can_view(
    user: User, position_ids: Iterable[int], user_ids: Iterable[int], is_blocked: bool = False
) -> bool:
    if is_access_admin(user):
        return True
    if is_blocked:
        return False
    position_ids = set(position_ids)
    user_ids = set(user_ids)
    if not position_ids and not user_ids:
        return True
    if user.id in user_ids:
        return True
    position_id = user.employee.position_id if user.employee else None
    return position_id is not None and position_id in position_ids


# ---------- Chức năng chính (module) ----------


def get_module_access(db: Session, module_key: str) -> tuple[list[int], list[int]]:
    position_ids = db.scalars(
        select(module_access_positions.c.position_id).where(module_access_positions.c.module_key == module_key)
    ).all()
    user_ids = db.scalars(
        select(module_access_users.c.user_id).where(module_access_users.c.module_key == module_key)
    ).all()
    return list(position_ids), list(user_ids)


def get_all_module_access(db: Session) -> dict[str, tuple[set[int], set[int]]]:
    result: dict[str, tuple[set[int], set[int]]] = {key: (set(), set()) for key in MODULE_KEYS}
    for key, pid in db.execute(select(module_access_positions.c.module_key, module_access_positions.c.position_id)):
        result.setdefault(key, (set(), set()))[0].add(pid)
    for key, uid in db.execute(select(module_access_users.c.module_key, module_access_users.c.user_id)):
        result.setdefault(key, (set(), set()))[1].add(uid)
    return result


def get_blocked_modules(db: Session) -> set[str]:
    return set(db.scalars(select(module_blocks.c.module_key)).all())


def is_module_blocked(db: Session, module_key: str) -> bool:
    return (
        db.execute(select(module_blocks.c.module_key).where(module_blocks.c.module_key == module_key)).first()
        is not None
    )


def can_view_module(db: Session, user: User, module_key: str) -> bool:
    if is_access_admin(user):
        return True
    position_ids, user_ids = get_module_access(db, module_key)
    return user_can_view(user, position_ids, user_ids, is_module_blocked(db, module_key))


def has_admin_default_access(db: Session, user: User, key: str) -> bool:
    """Dùng cho ADMIN_DEFAULT_KEYS: chưa chọn ai = CHỈ admin có quyền (không phải tất cả)."""
    position_ids, user_ids = get_module_access(db, key)
    nobody_selected = not position_ids and not user_ids
    return user_can_view(user, position_ids, user_ids, nobody_selected or is_module_blocked(db, key))


def can_view_document_archive(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, DOCUMENT_ARCHIVE_KEY)


def can_upload_document(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, DOCUMENT_UPLOAD_KEY)


MODULE_FORBIDDEN = HTTPException(
    status_code=status.HTTP_403_FORBIDDEN, detail="Bạn không được phân quyền truy cập chức năng này"
)


def require_module_access(module_key: str):
    """Dependency chặn toàn bộ API của 1 chức năng chính với người không được phân quyền."""

    def _checker(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)) -> User:
        if not can_view_module(db, current_user, module_key):
            raise MODULE_FORBIDDEN
        return current_user

    return _checker


def personnel_router_guard(
    request: Request, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
) -> None:
    """Router /personnel phục vụ 2 chức năng: /employees* thuộc "Hồ sơ nhân sự"; ghi phòng ban/
    chức vụ thuộc "Master Data". GET phòng ban/chức vụ là tra cứu dùng chung (form nhân viên...)
    nên không chặn."""
    path = request.url.path
    if "/employees" in path:
        module_key = "personnel"
    elif request.method != "GET":
        module_key = "master-data"
    else:
        return
    if not can_view_module(db, current_user, module_key):
        raise MODULE_FORBIDDEN
