"""Mẫu "Phân quyền xem theo phòng ban / chức danh / Zei Level / tài khoản" dùng chung (xem CLAUDE.md mục cùng tên).

Quy tắc DUY NHẤT, mọi nơi đều gọi `user_can_view`:
- is_blocked=True -> không ai xem được, kể cả có tên trong phòng ban/chức danh/tài khoản bên dưới
  (nút "Chặn tất cả" riêng trong popup Phân quyền - ưu tiên cao hơn danh sách allow-list).
- Cả 4 danh sách (phòng ban, chức danh, Zei Level, tài khoản) trống -> tất cả được xem (mặc định).
- Có chọn -> xem được khi phòng ban HOẶC chức danh HOẶC Zei Level (theo chức danh) của hồ sơ nhân viên gắn với tài khoản nằm trong danh sách
  tương ứng, HOẶC tài khoản nằm trong danh sách tài khoản.
- Vai trò trong ACCESS_ADMIN_ROLES luôn xem được (kể cả khi is_blocked=True) và là vai trò duy
  nhất được cấu hình.
"""

import re
from typing import NamedTuple

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.access import (
    module_access_departments,
    module_access_levels,
    module_access_positions,
    module_access_users,
    module_blocks,
)
from app.models.personnel import Position, PositionLevel
from app.models.user import Role, User

ACCESS_ADMIN_ROLES = (Role.SYSTEM_ADMIN,)


class AccessLists(NamedTuple):
    """Id được chọn trong popup Phân quyền của 1 đối tượng."""

    position_ids: set[int]
    user_ids: set[int]
    department_ids: set[int]
    levels: set[PositionLevel]

    @classmethod
    def empty(cls) -> "AccessLists":
        return cls(set(), set(), set(), set())

    @classmethod
    def of(cls, target) -> "AccessLists":
        """Từ đối tượng có allowed_positions / allowed_users / allowed_departments / allowed_levels (nhóm, tài liệu)."""
        return cls(
            {p.id for p in target.allowed_positions},
            {u.id for u in target.allowed_users},
            {d.id for d in target.allowed_departments},
            set(target.allowed_levels),
        )

    @property
    def nobody_selected(self) -> bool:
        return not any(self)

# Cấu hình phân quyền ban đầu của Tài liệu văn bản ban hành: nhóm nghiệp vụ mới tạo và quyền upload chỉ
# dành cho System Admin + chức danh này. Seed vào DB có sẵn bằng migration 3bf8d380c260 (xem DEPLOYMENT.md
# mục "Cấu hình phân quyền mặc định"); nhóm tạo sau qua giao diện được gán ở create_group.
DEFAULT_DOCUMENT_POSITION_TITLE = "CEO"
# Khóa của "nhóm nghiệp vụ" trong bảng mặc định dưới (không phải 1 module, dùng chung cho mọi nhóm)
DOCUMENT_GROUP_DEFAULT_KEY = "document-group"
# Giá trị MẶC ĐỊNH của từng đối tượng phân quyền: dùng khi tạo mới, khi bấm "Reset về mặc định" và khi seed
# DB mới (scripts/seed_access_defaults.py). User chốt: MỌI chỗ có nút Phân quyền mặc định = System Admin (vốn
# luôn có quyền) + chức danh CEO. Riêng từng tài liệu mặc định "theo nhóm" (không nằm trong bảng này).
# Bảng được điền đủ mọi khóa ở cuối file (sau MODULE_KEYS / SUB_PERMISSION_KEYS). Nhớ cập nhật DEPLOYMENT.md mục 9.
DEFAULT_POSITION_TITLES: dict[str, tuple[str, ...]] = {}


def default_positions(db: Session, key: str) -> list[Position]:
    """Chức danh mặc định của 1 đối tượng phân quyền (chức danh đã bị xóa / đổi tên thì bỏ qua)."""
    titles = DEFAULT_POSITION_TITLES.get(key)
    if not titles:
        return []
    return db.query(Position).filter(Position.title.in_(titles)).order_by(Position.id).all()

# Mã các chức năng chính ở trang chủ - PHẢI khớp `key` trong apps/frontend/src/config/modules.ts
MODULE_KEYS = (
    "personnel",
    "benefits",
    "attendance",
    "assets",
    "documents",
    "training",
    "dev-requests",
)


# Chức năng chính KHÔNG phân quyền ở ngoài (user chốt): ai cũng vào được, không có nút Phân quyền ở trang chủ vì bên
# trong đã phân quyền riêng (Tài liệu: theo từng nhóm và tài liệu). Cấu hình cũ còn trong DB bị bỏ qua.
# Phải khớp `openToAll` trong apps/frontend/src/config/modules.ts.
OPEN_MODULE_KEYS = ("documents",)

# Quyền phụ trong Tài liệu văn bản ban hành. Lưu chung bảng module_access_* nhưng không phải chức năng
# chính ở trang chủ, và mặc định khác: chưa chọn ai = CHỈ admin (xem has_admin_default_access).
DOCUMENT_ARCHIVE_KEY = "documents-archive"  # xem Lưu trữ (thùng rác)
DOCUMENT_UPLOAD_KEY = "documents-upload"  # upload tài liệu
# Quyền phụ trong Hồ sơ nhân sự (cấu hình bằng nút Phân quyền trên trang). Người không xem được
# trang (chức năng chính "personnel") thì cũng không có các quyền này.
PERSONNEL_DETAIL_KEY = "personnel-detail"  # xem chi tiết hồ sơ + thông tin cá nhân nhạy cảm (CCCD, ngân hàng...)
PERSONNEL_FILES_KEY = "personnel-files"  # xem / tải file đính kèm (hợp đồng, phụ lục...)
PERSONNEL_EXPORT_KEY = "personnel-export"  # xuất Excel danh sách
# Quyền phụ trong Đào tạo nội bộ, chỉ có tác dụng với người quản lý (quyền "training")
TRAINING_ARCHIVE_KEY = "training-archive"  # xem Lưu trữ đề thi
# Cả 3 quyền phụ của Hồ sơ nhân sự đều nhạy cảm (CCCD, ngân hàng, hợp đồng) -> chưa chọn ai = chỉ admin
ADMIN_DEFAULT_KEYS = (
    DOCUMENT_ARCHIVE_KEY,
    DOCUMENT_UPLOAD_KEY,
    PERSONNEL_DETAIL_KEY,
    PERSONNEL_FILES_KEY,
    PERSONNEL_EXPORT_KEY,
    TRAINING_ARCHIVE_KEY,
)
SUB_PERMISSION_KEYS = ADMIN_DEFAULT_KEYS
# Mọi quyền theo mã cấu hình được (có nút Phân quyền): trang Quản lý phân quyền, API ghi và seed đều đọc danh sách này
CONFIGURABLE_KEYS = tuple(k for k in (*MODULE_KEYS, *SUB_PERMISSION_KEYS) if k not in OPEN_MODULE_KEYS)

# Mọi chỗ có nút Phân quyền (chức năng chính, quyền phụ, nhóm nghiệp vụ tài liệu) -> mặc định CEO
DEFAULT_POSITION_TITLES.update(
    {key: (DEFAULT_DOCUMENT_POSITION_TITLE,) for key in (*CONFIGURABLE_KEYS, DOCUMENT_GROUP_DEFAULT_KEY)}
)
# Chức năng chính có mặc định "chỉ admin" (chưa chọn ai = chỉ System Admin), thay vì "tất cả".
# Hồ sơ nhân sự chứa thông tin cá nhân của toàn công ty -> admin phải chủ động cấp quyền.
# Phải khớp `adminOnlyByDefault` trong apps/frontend/src/config/modules.ts.
ADMIN_DEFAULT_MODULE_KEYS = ("personnel", "training")
# Danh sách phân quyền của các chức năng này = người QUẢN LÝ (toàn quyền bên trong), không phải người được vào:
# mọi người đều thấy và vào được, chỉ xem phần của mình (vd Đào tạo nội bộ: đề thi được giao). "Chặn tất cả" thì
# vẫn ẩn với mọi người trừ admin. API quản lý phải dùng require_module_manage, KHÔNG phải require_module_access.
MANAGED_MODULE_KEYS = ("training",)


def module_visible(user: User, module_key: str, lists: AccessLists, is_blocked: bool) -> bool:
    """Có thấy và vào được chức năng chính không."""
    if module_key in OPEN_MODULE_KEYS:
        return True
    if module_key in MANAGED_MODULE_KEYS:
        return is_access_admin(user) or not is_blocked
    return module_granted(user, module_key, lists, is_blocked)


def module_granted(user: User, module_key: str, lists: AccessLists, is_blocked: bool) -> bool:
    """Có thuộc danh sách phân quyền không, gồm cả mặc định "chỉ admin" của ADMIN_DEFAULT_MODULE_KEYS."""
    if module_key in ADMIN_DEFAULT_MODULE_KEYS and lists.nobody_selected:
        is_blocked = True
    return user_can_view(user, lists, is_blocked)


def is_access_admin(user: User) -> bool:
    return user.role in ACCESS_ADMIN_ROLES


def user_can_view(user: User, lists: AccessLists, is_blocked: bool = False) -> bool:
    if is_access_admin(user):
        return True
    if is_blocked:
        return False
    if lists.nobody_selected or user.id in lists.user_ids:
        return True
    employee = user.employee
    # Hồ sơ chưa có phòng ban / chức danh: id là None, không bao giờ nằm trong danh sách
    return employee is not None and (
        employee.position_id in lists.position_ids
        or employee.department_id in lists.department_ids
        or (employee.position is not None and employee.position.level in lists.levels)
    )


# ---------- Chức năng chính (module) ----------


# Cột giá trị của từng bảng nối, đúng thứ tự trường của AccessLists
_MODULE_ACCESS_COLUMNS = (
    module_access_positions.c.position_id,
    module_access_users.c.user_id,
    module_access_departments.c.department_id,
    module_access_levels.c.level,
)


def get_module_access(db: Session, module_key: str) -> AccessLists:
    return AccessLists(
        *(
            set(db.scalars(select(column).where(column.table.c.module_key == module_key)))
            for column in _MODULE_ACCESS_COLUMNS
        )
    )


def get_all_module_access(db: Session) -> dict[str, AccessLists]:
    result = {key: AccessLists.empty() for key in MODULE_KEYS}
    for index, column in enumerate(_MODULE_ACCESS_COLUMNS):
        for key, value in db.execute(select(column.table.c.module_key, column)):
            result.setdefault(key, AccessLists.empty())[index].add(value)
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
    return module_visible(user, module_key, get_module_access(db, module_key), is_module_blocked(db, module_key))


def can_manage_module(db: Session, user: User, module_key: str) -> bool:
    """Chỉ dùng cho MANAGED_MODULE_KEYS."""
    if is_access_admin(user):
        return True
    return module_granted(user, module_key, get_module_access(db, module_key), is_module_blocked(db, module_key))


def has_admin_default_access(db: Session, user: User, key: str) -> bool:
    """Dùng cho ADMIN_DEFAULT_KEYS: chưa chọn ai = CHỈ admin có quyền (không phải tất cả)."""
    lists = get_module_access(db, key)
    return user_can_view(user, lists, lists.nobody_selected or is_module_blocked(db, key))


def can_view_document_archive(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, DOCUMENT_ARCHIVE_KEY)


def can_upload_document(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, DOCUMENT_UPLOAD_KEY)


def can_view_personnel_detail(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, PERSONNEL_DETAIL_KEY)


def can_view_personnel_files(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, PERSONNEL_FILES_KEY)


def can_export_personnel(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, PERSONNEL_EXPORT_KEY)


def sees_all_surveys(user: User) -> bool:
    """User chốt: System Admin và CEO thấy mọi kỳ khảo sát, đề thi, kết quả; người quản lý khác chỉ thấy của kỳ MÌNH TẠO.
    CEO = chức danh "CEO" hoặc Zei Level CEO. Áp dụng qua survey_scope / require_visible_survey (exam_service.py)."""
    position = user.employee.position if user.employee else None
    return user.role in ACCESS_ADMIN_ROLES or (
        position is not None
        and (position.level is PositionLevel.CEO or position.title == DEFAULT_DOCUMENT_POSITION_TITLE)
    )


def can_view_exam_archive(db: Session, user: User) -> bool:
    return has_admin_default_access(db, user, TRAINING_ARCHIVE_KEY)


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


def require_module_manage(module_key: str):
    """Dependency chặn API quản lý của chức năng trong MANAGED_MODULE_KEYS với người không được phân quyền."""

    def _checker(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)) -> User:
        if not can_manage_module(db, current_user, module_key):
            raise MODULE_FORBIDDEN
        return current_user

    return _checker


def personnel_router_guard(
    request: Request, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
) -> None:
    """/employees* thuộc chức năng chính "Hồ sơ nhân sự". Phòng ban/chức danh: GET là tra cứu dùng chung
    (form nhân viên, popup phân quyền...) nên không chặn; ghi thì chỉ admin (require_roles ở từng route)."""
    if "/employees" not in request.url.path or can_view_module(db, current_user, "personnel"):
        return
    # Ngoại lệ: mọi người luôn xem/tải được file đính kèm và ảnh của CHÍNH MÌNH (Trang cá nhân),
    # kể cả khi không được xem trang Hồ sơ nhân sự. Chỉ GET; route vẫn tự kiểm tra quyền lần nữa.
    own = _OWN_RECORD_PATH.search(request.url.path)
    if (
        request.method == "GET"
        and own
        and current_user.employee is not None
        and int(own.group(1)) == current_user.employee.id
    ):
        return
    raise MODULE_FORBIDDEN


_OWN_RECORD_PATH = re.compile(r"/employees/(\d+)/(?:documents/\d+/(?:preview|download)|avatar)$")
