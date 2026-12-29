"""màu nhóm tài liệu chỉ còn màu lạnh: đổi các màu nóng đã chọn sang màu lạnh

Revision ID: b0d2f4a6c8e9
Revises: a9c1e3f5b7d8
Create Date: 2026-12-30 19:30:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'b0d2f4a6c8e9'
down_revision: Union[str, None] = 'a9c1e3f5b7d8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COOL = {'red': 'indigo', 'orange': 'cyan', 'yellow': 'blue', 'pink': 'violet'}


def upgrade() -> None:
    for old, new in COOL.items():
        op.execute(f"UPDATE document_groups SET color = '{new}' WHERE color = '{old}'")


def downgrade() -> None:
    # Bản cũ không có các màu này: về mặc định. Màu nóng trước đó không khôi phục được
    op.execute("UPDATE document_groups SET color = 'brand' WHERE color IN ('blue', 'cyan', 'green', 'indigo')")
