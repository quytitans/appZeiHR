"""loai de thi: ly thuyet / thuc hanh

Revision ID: d7ebf9135c42
Revises: c6dae8024b31
Create Date: 2026-12-27 01:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7ebf9135c42'
down_revision: Union[str, None] = 'c6dae8024b31'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    kind = sa.Enum('THEORY', 'PRACTICE', name='examkind')
    # Mọi đề tạo trước đây đều là lý thuyết
    op.add_column('exams', sa.Column('kind', kind, server_default='THEORY', nullable=False))
    op.alter_column('exams', 'kind', existing_type=kind, server_default=None, existing_nullable=False)


def downgrade() -> None:
    op.drop_column('exams', 'kind')
