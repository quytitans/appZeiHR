"""màu của nhóm nghiệp vụ (Tài liệu văn bản ban hành)

Revision ID: a9c1e3f5b7d8
Revises: f8b0d2e4a6c7
Create Date: 2026-12-30 18:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a9c1e3f5b7d8'
down_revision: Union[str, None] = 'f8b0d2e4a6c7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('document_groups', sa.Column('color', sa.String(length=20), server_default='brand', nullable=False))


def downgrade() -> None:
    op.drop_column('document_groups', 'color')
