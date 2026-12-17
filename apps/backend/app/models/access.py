"""Phân quyền xem các chức năng chính ở trang chủ (theo chức danh / tài khoản).

Chức năng chính là cấu hình tĩnh (mã trong MODULE_KEYS, khớp apps/frontend/src/config/modules.ts)
nên không có bảng riêng - 2 bảng nối dùng thẳng mã chức năng. Không có dòng nào cho 1 mã =
mặc định, tất cả được xem. Quy tắc chung: xem app/common/access.py.
"""

from sqlalchemy import Column, ForeignKey, String, Table

from app.db.base_class import Base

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

# Chặn hoàn toàn 1 chức năng với mọi vai trò trừ ACCESS_ADMIN_ROLES, bất kể chức danh/tài khoản
# được chọn ở module_access_positions/users (xem user_can_view ở app/common/access.py). Có dòng
# cho 1 mã = đang bị chặn; không có dòng = không chặn.
module_blocks = Table(
    "module_blocks",
    Base.metadata,
    Column("module_key", String(50), primary_key=True),
)
