"""loai de xuat phat trien: loi, cai tien, tinh nang moi

Revision ID: b4c6d8e0f2a3
Revises: a3b5c7d9e1f2
Create Date: 2026-12-26 21:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4c6d8e0f2a3'
down_revision: Union[str, None] = 'a3b5c7d9e1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # NULL = đề xuất gửi trước khi có phân loại
    op.add_column(
        'dev_requests',
        sa.Column('kind', sa.Enum('BUG', 'IMPROVEMENT', 'FEATURE', name='devrequestkind'), nullable=True),
    )


def downgrade() -> None:
    op.drop_column('dev_requests', 'kind')
