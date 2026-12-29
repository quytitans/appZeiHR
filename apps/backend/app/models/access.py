"""Phân quyền xem các chức năng chính ở trang chủ (theo phòng ban / chức danh / Zei Level / tài khoản).

Chức năng chính là cấu hình tĩnh (mã trong MODULE_KEYS, khớp apps/frontend/src/config/modules.ts)
nên không có bảng riêng - các bảng nối dùng thẳng mã chức năng. Không có dòng nào cho 1 mã =
mặc định, tất cả được xem. Quy tắc chung: xem app/common/access.py.
"""

from sqlalchemy import Column, Enum, ForeignKey, String, Table

from app.db.base_class import Base
from app.models.personnel import PositionLevel

module_access_positions = Table(
    "module_access_positions",
    Base.metadata,
    Column("module_key", String(50), primary_key=True),
    Column("position_id", ForeignKey("positions.id", ondelete="CASCADE"), primary_key=True),
)

module_access_users = Table(
    "module_access_users",
    Base.metadata,
    Column("module_key", String(50), primary_key=True),
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
)

module_access_departments = Table(
    "module_access_departments",
    Base.metadata,
    Column("module_key", String(50), primary_key=True),
    Column("department_id", ForeignKey("departments.id", ondelete="CASCADE"), primary_key=True),
)

# Zei Level của chức danh đang giữ (danh sách cố định nên lưu thẳng giá trị)
module_access_levels = Table(
    "module_access_levels",
    Base.metadata,
    Column("module_key", String(50), primary_key=True),
    Column("level", Enum(PositionLevel), primary_key=True),
)

# Chặn hoàn toàn 1 chức năng với mọi vai trò trừ ACCESS_ADMIN_ROLES, bất kể phòng ban/chức danh/tài khoản
# được chọn ở module_access_* (xem user_can_view ở app/common/access.py). Có dòng
# cho 1 mã = đang bị chặn; không có dòng = không chặn.
module_blocks = Table(
    "module_blocks",
    Base.metadata,
    Column("module_key", String(50), primary_key=True),
)
