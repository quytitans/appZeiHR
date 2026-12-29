"""phân quyền xem theo Zei Level (tab cạnh Chức danh) cho mọi chỗ có nút Phân quyền

Revision ID: d6f8b0c2e4a5
Revises: c5e7a9b1d3f4
Create Date: 2026-12-29 23:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd6f8b0c2e4a5'
down_revision: Union[str, None] = 'c5e7a9b1d3f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _level_column() -> sa.Column:
    return sa.Column(
        'level', sa.Enum('STAFF', 'TEAM_LEAD', 'DEPARTMENT_HEAD', 'DIRECTOR', 'CEO', name='positionlevel'), nullable=False
    )


def upgrade() -> None:
    op.create_table('module_access_levels',
    sa.Column('module_key', sa.String(length=50), nullable=False),
    _level_column(),
    sa.PrimaryKeyConstraint('module_key', 'level')
    )
    op.create_table('document_group_levels',
    sa.Column('group_id', sa.Integer(), nullable=False),
    _level_column(),
    sa.ForeignKeyConstraint(['group_id'], ['document_groups.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('group_id', 'level')
    )
    op.create_table('issued_document_levels',
    sa.Column('document_id', sa.Integer(), nullable=False),
    _level_column(),
    sa.ForeignKeyConstraint(['document_id'], ['issued_documents.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('document_id', 'level')
    )


def downgrade() -> None:
    """Lưu ý: đối tượng chỉ giới hạn bằng Zei Level sẽ thành danh sách trống (= mặc định của danh sách trống)."""
    op.drop_table('issued_document_levels')
    op.drop_table('document_group_levels')
    op.drop_table('module_access_levels')
