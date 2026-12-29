"""phân quyền xem theo phòng ban (thêm cạnh chức danh và tài khoản) cho mọi chỗ có nút Phân quyền

Revision ID: c5e7a9b1d3f4
Revises: 283d556721eb
Create Date: 2026-12-29 23:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c5e7a9b1d3f4'
down_revision: Union[str, None] = '283d556721eb'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('module_access_departments',
    sa.Column('module_key', sa.String(length=50), nullable=False),
    sa.Column('department_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['department_id'], ['departments.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('module_key', 'department_id')
    )
    op.create_table('document_group_departments',
    sa.Column('group_id', sa.Integer(), nullable=False),
    sa.Column('department_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['department_id'], ['departments.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['group_id'], ['document_groups.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('group_id', 'department_id')
    )
    op.create_table('issued_document_departments',
    sa.Column('document_id', sa.Integer(), nullable=False),
    sa.Column('department_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['department_id'], ['departments.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['document_id'], ['issued_documents.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('document_id', 'department_id')
    )


def downgrade() -> None:
    """Lưu ý: đối tượng chỉ giới hạn bằng phòng ban sẽ thành danh sách trống (= mặc định của danh sách trống)."""
    op.drop_table('issued_document_departments')
    op.drop_table('document_group_departments')
    op.drop_table('module_access_departments')
