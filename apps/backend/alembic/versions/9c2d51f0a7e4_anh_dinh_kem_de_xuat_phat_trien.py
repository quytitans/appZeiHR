"""anh dinh kem de xuat phat trien

Revision ID: 9c2d51f0a7e4
Revises: 7f9f2e8e691f
Create Date: 2026-12-25 23:45:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9c2d51f0a7e4'
down_revision: Union[str, None] = '7f9f2e8e691f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'dev_request_images',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('dev_request_id', sa.Integer(), nullable=False),
        sa.Column('drive_file_id', sa.String(length=100), nullable=False),
        sa.Column('file_name', sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(['dev_request_id'], ['dev_requests.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_dev_request_images_dev_request_id'), 'dev_request_images', ['dev_request_id'], unique=False)


def downgrade() -> None:
    # Chỉ mất bản ghi; file ảnh trên Drive phải xóa tay nếu đã có
    op.drop_table('dev_request_images')
