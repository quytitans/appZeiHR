"""remove master data module access

Chức năng chính "Master Data" bị bỏ: quản lý phòng ban/chức vụ chuyển vào màn Hồ sơ nhân sự, chỉ
System Admin thao tác được. Xóa phân quyền đã cấu hình cho mã "master-data" (không còn trong MODULE_KEYS).

Revision ID: 74d9cf7cd8d0
Revises: e6a6c0bbbb05
Create Date: 2026-12-22 04:25:21.541954

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '74d9cf7cd8d0'
down_revision: Union[str, None] = 'e6a6c0bbbb05'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    for table in ("module_access_positions", "module_access_users", "module_blocks"):
        op.execute(f"DELETE FROM {table} WHERE module_key = 'master-data'")


def downgrade() -> None:
    # Phân quyền đã xóa không khôi phục được; trống = mặc định ai cũng xem được
    pass
