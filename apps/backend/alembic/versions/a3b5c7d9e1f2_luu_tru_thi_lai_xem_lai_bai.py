"""luu tru de thi, thi lai, xao dap an, xem lai bai, so lan roi man hinh

Revision ID: a3b5c7d9e1f2
Revises: f90d1b357e64
Create Date: 2026-12-26 20:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3b5c7d9e1f2'
down_revision: Union[str, None] = 'f90d1b357e64'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ARCHIVE_KEY = 'training-archive'


def upgrade() -> None:
    op.add_column('exams', sa.Column('allow_retake', sa.Boolean(), server_default='0', nullable=False))
    op.add_column('exams', sa.Column('archived_at', sa.DateTime(), nullable=True))
    op.add_column('exams', sa.Column('archived_by_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_exams_archived_by', 'exams', 'users', ['archived_by_id'], ['id'], ondelete='SET NULL')

    op.add_column('exam_attempts', sa.Column('attempt_no', sa.SmallInteger(), server_default='1', nullable=False))
    op.add_column('exam_attempts', sa.Column('option_order', sa.JSON(), nullable=True))
    op.add_column('exam_attempts', sa.Column('leave_count', sa.SmallInteger(), server_default='0', nullable=False))
    op.add_column('exam_attempts', sa.Column('reviewed_at', sa.DateTime(), nullable=True))
    # Tạo khóa mới TRƯỚC khi bỏ khóa cũ: khóa ngoại exam_id cần luôn có index bắt đầu bằng exam_id
    op.create_unique_constraint('uq_exam_attempts_exam_user_no', 'exam_attempts', ['exam_id', 'user_id', 'attempt_no'])
    op.drop_constraint('uq_exam_attempts_exam_user', 'exam_attempts', type_='unique')

    # Quyền xem Lưu trữ đề thi: mặc định chức danh CEO như mọi chỗ khác (DB mới thì seed_access_defaults.py lo)
    op.execute(
        sa.text(
            "INSERT INTO module_access_positions (module_key, position_id) "
            "SELECT :key, MIN(id) FROM positions WHERE title = 'CEO' HAVING MIN(id) IS NOT NULL"
        ).bindparams(key=ARCHIVE_KEY)
    )


def downgrade() -> None:
    for table in ('module_access_positions', 'module_access_users', 'module_blocks'):
        op.execute(sa.text(f"DELETE FROM {table} WHERE module_key = :key").bindparams(key=ARCHIVE_KEY))
    # Bản cũ chỉ chứa được 1 lượt mỗi người: giữ lượt đầu
    op.execute("DELETE FROM exam_attempts WHERE attempt_no > 1")
    op.create_unique_constraint('uq_exam_attempts_exam_user', 'exam_attempts', ['exam_id', 'user_id'])
    op.drop_constraint('uq_exam_attempts_exam_user_no', 'exam_attempts', type_='unique')
    for column in ('reviewed_at', 'leave_count', 'option_order', 'attempt_no'):
        op.drop_column('exam_attempts', column)
    op.drop_constraint('fk_exams_archived_by', 'exams', type_='foreignkey')
    for column in ('archived_by_id', 'archived_at', 'allow_retake'):
        op.drop_column('exams', column)
