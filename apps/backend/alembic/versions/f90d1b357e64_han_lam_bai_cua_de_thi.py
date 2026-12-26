"""han lam bai cua de thi

Revision ID: f90d1b357e64
Revises: e8fc0a246d53
Create Date: 2026-12-27 11:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f90d1b357e64'
down_revision: Union[str, None] = 'e8fc0a246d53'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # NULL = đề tạo trước khi có hạn làm bài, phải đặt hạn rồi mới lưu / công khai được
    op.add_column('exams', sa.Column('due_date', sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column('exams', 'due_date')
