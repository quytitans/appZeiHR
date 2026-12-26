"""bai lam cua nguoi thi

Revision ID: e8fc0a246d53
Revises: d7ebf9135c42
Create Date: 2026-12-27 09:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e8fc0a246d53'
down_revision: Union[str, None] = 'd7ebf9135c42'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'exam_attempts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('exam_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=False),
        sa.Column('deadline_at', sa.DateTime(), nullable=False),
        sa.Column('question_order', sa.JSON(), nullable=False),
        sa.Column('answers', sa.JSON(), nullable=False),
        sa.Column('submitted_at', sa.DateTime(), nullable=True),
        sa.Column('end_reason', sa.Enum('SUBMITTED', 'STOPPED', 'TIMED_OUT', name='attemptend'), nullable=True),
        sa.Column('correct_count', sa.SmallInteger(), nullable=True),
        sa.Column('score', sa.Numeric(precision=9, scale=2), nullable=True),
        sa.Column('total_points', sa.Numeric(precision=9, scale=2), nullable=True),
        sa.Column('pass_percent', sa.SmallInteger(), nullable=True),
        sa.Column('passed', sa.Boolean(), nullable=True),
        sa.ForeignKeyConstraint(['exam_id'], ['exams.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('exam_id', 'user_id', name='uq_exam_attempts_exam_user'),
    )
    op.create_index(op.f('ix_exam_attempts_user_id'), 'exam_attempts', ['user_id'])


def downgrade() -> None:
    op.drop_table('exam_attempts')
