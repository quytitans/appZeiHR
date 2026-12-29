"""kỳ khảo sát: cấu hình thi (người thi, công khai, hạn, thi lại, số phút, % đạt) chuyển từ đề lên kỳ

Dữ liệu cũ: mỗi đề hiện có trở thành 1 kỳ riêng (cùng tên, cấu hình, người thi, Lưu trữ), bài làm gắn vào kỳ đó nên
số thứ tự lượt thi không đổi.

Revision ID: b1d7ec3a27a7
Revises: b4c6d8e0f2a3
Create Date: 2026-12-29 02:36:25.384339

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

# revision identifiers, used by Alembic.
revision: str = 'b1d7ec3a27a7'
down_revision: Union[str, None] = 'b4c6d8e0f2a3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

FK_EXAM_SURVEY = "fk_exams_survey_id"
FK_ATTEMPT_SURVEY = "fk_exam_attempts_survey_id"


def upgrade() -> None:
    op.create_table('exam_surveys',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('status', sa.Enum('DRAFT', 'PUBLISHED', name='examstatus'), nullable=False),
    sa.Column('pass_percent', sa.SmallInteger(), nullable=False),
    sa.Column('duration_minutes', sa.SmallInteger(), nullable=False),
    sa.Column('due_date', sa.Date(), nullable=True),
    sa.Column('allow_retake', sa.Boolean(), server_default='0', nullable=False),
    sa.Column('created_by_id', sa.Integer(), nullable=True),
    sa.Column('archived_at', sa.DateTime(), nullable=True),
    sa.Column('archived_by_id', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['archived_by_id'], ['users.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('exam_survey_candidates',
    sa.Column('survey_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['survey_id'], ['exam_surveys.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('survey_id', 'user_id')
    )
    op.create_index(op.f('ix_exam_survey_candidates_user_id'), 'exam_survey_candidates', ['user_id'], unique=False)

    op.add_column('exams', sa.Column('survey_id', sa.Integer(), nullable=True))
    op.add_column('exam_attempts', sa.Column('survey_id', sa.Integer(), nullable=True))

    # --- Dữ liệu: mỗi đề -> 1 kỳ ---
    conn = op.get_bind()
    exams = conn.execute(sa.text(
        "SELECT id, name, status, pass_percent, duration_minutes, due_date, allow_retake, created_by_id, "
        "archived_at, archived_by_id, created_at FROM exams ORDER BY id"
    )).mappings().all()
    insert = sa.text(
        "INSERT INTO exam_surveys (name, status, pass_percent, duration_minutes, due_date, allow_retake, "
        "created_by_id, archived_at, archived_by_id, created_at, updated_at) VALUES (:name, :status, :pass_percent, "
        ":duration_minutes, :due_date, :allow_retake, :created_by_id, :archived_at, :archived_by_id, :created_at, "
        ":created_at)"
    )
    for exam in exams:
        survey_id = conn.execute(insert, dict(exam)).lastrowid
        conn.execute(sa.text("UPDATE exams SET survey_id = :s WHERE id = :e"), {"s": survey_id, "e": exam["id"]})
        conn.execute(sa.text("UPDATE exam_attempts SET survey_id = :s WHERE exam_id = :e"), {"s": survey_id, "e": exam["id"]})
        conn.execute(
            sa.text("INSERT INTO exam_survey_candidates (survey_id, user_id) SELECT :s, user_id FROM exam_candidates WHERE exam_id = :e"),
            {"s": survey_id, "e": exam["id"]},
        )

    op.alter_column('exams', 'survey_id', existing_type=sa.Integer(), nullable=False)
    op.alter_column('exam_attempts', 'survey_id', existing_type=sa.Integer(), nullable=False)
    op.create_index(op.f('ix_exams_survey_id'), 'exams', ['survey_id'], unique=False)
    op.create_foreign_key(FK_EXAM_SURVEY, 'exams', 'exam_surveys', ['survey_id'], ['id'], ondelete='RESTRICT')

    # Index riêng cho exam_id phải có TRƯỚC khi bỏ unique cũ (FK exam_id đang dựa vào unique đó)
    op.create_index(op.f('ix_exam_attempts_exam_id'), 'exam_attempts', ['exam_id'], unique=False)
    op.drop_index('uq_exam_attempts_exam_user_no', table_name='exam_attempts')
    op.create_unique_constraint('uq_exam_attempts_survey_user_no', 'exam_attempts', ['survey_id', 'user_id', 'attempt_no'])
    op.create_foreign_key(FK_ATTEMPT_SURVEY, 'exam_attempts', 'exam_surveys', ['survey_id'], ['id'], ondelete='CASCADE')

    # Xóa thẳng bảng (kèm index): xóa riêng index user_id trước thì MySQL từ chối vì khóa ngoại đang dùng
    op.drop_table('exam_candidates')
    op.drop_column('exams', 'duration_minutes')
    op.drop_column('exams', 'allow_retake')
    op.drop_column('exams', 'due_date')
    op.drop_column('exams', 'pass_percent')
    op.drop_column('exams', 'status')


def downgrade() -> None:
    """Đưa cấu hình kỳ về lại từng đề. Kỳ nhiều đề + cùng 1 người thi nhiều đề trong kỳ thì số lượt có thể trùng
    (exam, user, attempt_no) - khi đó downgrade báo lỗi unique, cần xử lý tay."""
    op.add_column('exams', sa.Column('status', mysql.ENUM('DRAFT', 'PUBLISHED'), nullable=True))
    op.add_column('exams', sa.Column('pass_percent', mysql.SMALLINT(), nullable=True))
    op.add_column('exams', sa.Column('due_date', sa.DATE(), nullable=True))
    op.add_column('exams', sa.Column('allow_retake', mysql.TINYINT(display_width=1), server_default=sa.text("'0'"), nullable=False))
    op.add_column('exams', sa.Column('duration_minutes', mysql.SMALLINT(), nullable=True))
    op.execute(
        "UPDATE exams e JOIN exam_surveys s ON s.id = e.survey_id SET e.status = s.status, e.pass_percent = s.pass_percent, "
        "e.due_date = s.due_date, e.allow_retake = s.allow_retake, e.duration_minutes = s.duration_minutes"
    )
    op.alter_column('exams', 'status', existing_type=mysql.ENUM('DRAFT', 'PUBLISHED'), nullable=False)
    op.alter_column('exams', 'pass_percent', existing_type=mysql.SMALLINT(), nullable=False)
    op.alter_column('exams', 'duration_minutes', existing_type=mysql.SMALLINT(), nullable=False)
    op.create_table('exam_candidates',
    sa.Column('exam_id', mysql.INTEGER(), autoincrement=False, nullable=False),
    sa.Column('user_id', mysql.INTEGER(), autoincrement=False, nullable=False),
    sa.ForeignKeyConstraint(['exam_id'], ['exams.id'], name='exam_candidates_ibfk_1', ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name='exam_candidates_ibfk_2', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('exam_id', 'user_id'),
    )
    op.create_index('ix_exam_candidates_user_id', 'exam_candidates', ['user_id'], unique=False)
    op.execute(
        "INSERT INTO exam_candidates (exam_id, user_id) SELECT e.id, c.user_id FROM exams e "
        "JOIN exam_survey_candidates c ON c.survey_id = e.survey_id"
    )
    op.drop_constraint(FK_ATTEMPT_SURVEY, 'exam_attempts', type_='foreignkey')
    op.drop_constraint('uq_exam_attempts_survey_user_no', 'exam_attempts', type_='unique')
    op.create_index('uq_exam_attempts_exam_user_no', 'exam_attempts', ['exam_id', 'user_id', 'attempt_no'], unique=True)
    op.drop_index(op.f('ix_exam_attempts_exam_id'), table_name='exam_attempts')
    op.drop_column('exam_attempts', 'survey_id')
    op.drop_constraint(FK_EXAM_SURVEY, 'exams', type_='foreignkey')
    op.drop_index(op.f('ix_exams_survey_id'), table_name='exams')
    op.drop_column('exams', 'survey_id')
    op.drop_index(op.f('ix_exam_survey_candidates_user_id'), table_name='exam_survey_candidates')
    op.drop_table('exam_survey_candidates')
    op.drop_table('exam_surveys')
