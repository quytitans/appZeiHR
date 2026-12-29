"""khóa kỳ khảo sát: không ai bắt đầu / thi lại được, kết quả vẫn xem được

Revision ID: f8b0d2e4a6c7
Revises: e7a9c1d3f5b6
Create Date: 2026-12-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f8b0d2e4a6c7'
down_revision: Union[str, None] = 'e7a9c1d3f5b6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('exam_surveys', sa.Column('is_closed', sa.Boolean(), server_default='0', nullable=False))


def downgrade() -> None:
    op.drop_column('exam_surveys', 'is_closed')
