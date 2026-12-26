"""trang thai ban nhap / cong khai, ti le diem dat, thoi gian lam bai cua de thi

Revision ID: b5c9e7f13a20
Revises: a3b8d4e02f69
Create Date: 2026-12-27 00:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b5c9e7f13a20'
down_revision: Union[str, None] = 'a3b8d4e02f69'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _change_status(old: list[str], new: list[str], convert: str) -> None:
    """Đổi bộ giá trị ENUM mà không mất dữ liệu: mở rộng -> chuyển giá trị cũ -> thu hẹp."""
    both = sa.Enum(*old, *new, name='examstatus')
    op.alter_column('exams', 'status', existing_type=sa.Enum(*old, name='examstatus'), type_=both, nullable=False)
    op.execute(convert)
    op.alter_column('exams', 'status', existing_type=both, type_=sa.Enum(*new, name='examstatus'), nullable=False)


def upgrade() -> None:
    _change_status(['NEW'], ['DRAFT', 'PUBLISHED'], "UPDATE exams SET status = 'DRAFT', updated_at = updated_at")
    # Đề tạo trước khi có 2 cột này nhận 50% và 30 phút
    for name, value in (('pass_percent', '50'), ('duration_minutes', '30')):
        op.add_column('exams', sa.Column(name, sa.SmallInteger(), server_default=value, nullable=False))
        op.alter_column('exams', name, existing_type=sa.SmallInteger(), server_default=None, existing_nullable=False)


def downgrade() -> None:
    op.drop_column('exams', 'duration_minutes')
    op.drop_column('exams', 'pass_percent')
    _change_status(['DRAFT', 'PUBLISHED'], ['NEW'], "UPDATE exams SET status = 'NEW', updated_at = updated_at")
