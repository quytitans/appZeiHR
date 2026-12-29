"""Danh mục kỳ đánh giá thực hành tách riêng khỏi danh mục câu hỏi (bảng practice_categories, có sẵn "Khác").
Kỳ thực hành đang gắn danh mục câu hỏi nào thì chuyển sang danh mục thực hành CÙNG TÊN ("Khác" -> "Khác").

Revision ID: 283d556721eb
Revises: 89a7eb51a0bc
Create Date: 2026-12-29 06:47:49.862489

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '283d556721eb'
down_revision: Union[str, None] = '89a7eb51a0bc'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_NAME = "Khác"


def upgrade() -> None:
    op.create_table(
        'practice_categories',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('is_default', sa.Boolean(), server_default='0', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('name'),
    )
    conn = op.get_bind()
    conn.execute(sa.text("INSERT INTO practice_categories (name, is_default) VALUES (:name, 1)"), {"name": DEFAULT_NAME})

    # Bỏ FK cũ (sang question_categories) trước khi đổi giá trị cột
    op.drop_constraint('fk_exam_surveys_category_id', 'exam_surveys', type_='foreignkey')
    # Kỳ lý thuyết không dùng cột này
    conn.execute(sa.text("UPDATE exam_surveys SET category_id = NULL WHERE kind <> 'PRACTICE'"))
    used = conn.execute(sa.text(
        "SELECT DISTINCT q.id, q.name, q.is_default FROM exam_surveys s "
        "JOIN question_categories q ON q.id = s.category_id WHERE s.kind = 'PRACTICE'"
    )).all()
    default_id = conn.execute(sa.text("SELECT id FROM practice_categories WHERE is_default = 1")).scalar()
    for old_id, name, is_default in used:
        if is_default or name == DEFAULT_NAME:
            new_id = default_id
        else:
            conn.execute(sa.text("INSERT INTO practice_categories (name) VALUES (:name)"), {"name": name})
            new_id = conn.execute(sa.text("SELECT id FROM practice_categories WHERE name = :name"), {"name": name}).scalar()
        conn.execute(
            sa.text("UPDATE exam_surveys SET category_id = :new WHERE kind = 'PRACTICE' AND category_id = :old"),
            {"new": new_id, "old": old_id},
        )
    op.create_foreign_key(
        'fk_exam_surveys_category_id', 'exam_surveys', 'practice_categories', ['category_id'], ['id'], ondelete='SET NULL'
    )


def downgrade() -> None:
    conn = op.get_bind()
    op.drop_constraint('fk_exam_surveys_category_id', 'exam_surveys', type_='foreignkey')
    # Về lại danh mục câu hỏi cùng tên; không có thì để trống
    conn.execute(sa.text(
        "UPDATE exam_surveys s LEFT JOIN practice_categories p ON p.id = s.category_id "
        "LEFT JOIN question_categories q ON q.name = p.name SET s.category_id = q.id"
    ))
    op.create_foreign_key(
        'fk_exam_surveys_category_id', 'exam_surveys', 'question_categories', ['category_id'], ['id'], ondelete='SET NULL'
    )
    op.drop_table('practice_categories')
