"""so cau hoi yeu cau cua de thi

Revision ID: c6dae8024b31
Revises: b5c9e7f13a20
Create Date: 2026-12-27 01:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c6dae8024b31'
down_revision: Union[str, None] = 'b5c9e7f13a20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('exams', sa.Column('target_question_count', sa.SmallInteger(), nullable=True))
    # Đề có sẵn: không biết lúc tạo yêu cầu bao nhiêu câu -> coi số câu hiện có là đủ
    op.execute(
        "UPDATE exams SET updated_at = updated_at, target_question_count = "
        "GREATEST(1, (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = exams.id))"
    )
    op.alter_column('exams', 'target_question_count', existing_type=sa.SmallInteger(), nullable=False)


def downgrade() -> None:
    op.drop_column('exams', 'target_question_count')
