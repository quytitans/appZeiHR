"""câu hỏi tự luận: loại câu, gợi ý đáp án, tỉ lệ tự luận của đề, câu trả lời + kết quả chấm tay

Revision ID: e7a9c1d3f5b6
Revises: d6f8b0c2e4a5
Create Date: 2026-12-29 23:58:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e7a9c1d3f5b6'
down_revision: Union[str, None] = 'd6f8b0c2e4a5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_TYPE = sa.Enum('SINGLE', 'MULTIPLE', 'TRUE_FALSE', name='questiontype')
NEW_TYPE = sa.Enum('SINGLE', 'MULTIPLE', 'TRUE_FALSE', 'ESSAY', name='questiontype')


def upgrade() -> None:
    for table in ('questions', 'exam_questions'):
        op.alter_column(table, 'type', existing_type=OLD_TYPE, type_=NEW_TYPE, existing_nullable=False)
        op.add_column(table, sa.Column('sample_answer', sa.Text(), nullable=True))
    op.add_column('exams', sa.Column('essay_percent', sa.SmallInteger(), server_default='0', nullable=False))
    op.add_column('exam_attempts', sa.Column('essay_answers', sa.JSON(), nullable=True))
    op.add_column('exam_attempts', sa.Column('essay_grades', sa.JSON(), nullable=True))
    op.add_column('exam_attempts', sa.Column('graded_at', sa.DateTime(), nullable=True))
    op.add_column('exam_attempts', sa.Column('graded_by_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        'fk_exam_attempts_graded_by', 'exam_attempts', 'users', ['graded_by_id'], ['id'], ondelete='SET NULL'
    )


def downgrade() -> None:
    # Còn câu tự luận thì MySQL từ chối thu hẹp cột type ở bước đầu tiên: cố ý, không tự xóa câu hỏi / bài làm
    for table in ('questions', 'exam_questions'):
        op.alter_column(table, 'type', existing_type=NEW_TYPE, type_=OLD_TYPE, existing_nullable=False)
        op.drop_column(table, 'sample_answer')
    op.drop_constraint('fk_exam_attempts_graded_by', 'exam_attempts', type_='foreignkey')
    op.drop_column('exam_attempts', 'graded_by_id')
    op.drop_column('exam_attempts', 'graded_at')
    op.drop_column('exam_attempts', 'essay_grades')
    op.drop_column('exam_attempts', 'essay_answers')
    op.drop_column('exams', 'essay_percent')
