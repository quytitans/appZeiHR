"""document categories per group

Danh mục tài liệu chuyển từ dùng chung sang riêng cho từng nhóm nghiệp vụ, mỗi nhóm có 1 danh mục
mặc định "Khác". Dữ liệu cũ: mỗi nhóm (kể cả nhóm đang trong Lưu trữ) được chép toàn bộ danh mục
dùng chung, tài liệu trỏ sang bản chép trong nhóm của nó nên giữ nguyên phân loại.

Revision ID: e6a6c0bbbb05
Revises: a64c26265eae
Create Date: 2026-12-22 03:27:05.428101

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

# revision identifiers, used by Alembic.
revision: str = 'e6a6c0bbbb05'
down_revision: Union[str, None] = 'a64c26265eae'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_CATEGORY_NAME = "Khác"
FK_NAME = "fk_document_categories_group_id"


def _copy_categories_into_groups() -> None:
    conn = op.get_bind()
    shared = conn.execute(sa.text("SELECT id, name FROM document_categories WHERE group_id IS NULL")).all()
    group_ids = [row.id for row in conn.execute(sa.text("SELECT id FROM document_groups"))]

    insert = sa.text("INSERT INTO document_categories (group_id, name, is_default) VALUES (:g, :n, :d)")
    for group_id in group_ids:
        has_default = False
        for old_id, name in shared:
            # Danh mục dùng chung tên "Khác" (nếu có) trở thành danh mục mặc định của nhóm
            is_default = not has_default and name.strip().casefold() == DEFAULT_CATEGORY_NAME.casefold()
            has_default = has_default or is_default
            new_id = conn.execute(insert, {"g": group_id, "n": name, "d": is_default}).lastrowid
            conn.execute(
                sa.text(
                    "UPDATE issued_documents SET category_id = :new, updated_at = updated_at "
                    "WHERE group_id = :g AND category_id = :old"
                ),
                {"new": new_id, "g": group_id, "old": old_id},
            )
        if not has_default:
            conn.execute(insert, {"g": group_id, "n": DEFAULT_CATEGORY_NAME, "d": True})

    # Danh mục dùng chung không còn ai dùng thì bỏ; còn tài liệu chưa gán nhóm trỏ tới thì giữ lại
    conn.execute(
        sa.text(
            "DELETE FROM document_categories WHERE group_id IS NULL "
            "AND id NOT IN (SELECT category_id FROM issued_documents)"
        )
    )


def upgrade() -> None:
    op.add_column('document_categories', sa.Column('group_id', sa.Integer(), nullable=True))
    op.add_column('document_categories', sa.Column('is_default', sa.Boolean(), server_default='0', nullable=False))
    op.create_index(op.f('ix_document_categories_group_id'), 'document_categories', ['group_id'], unique=False)
    op.create_foreign_key(
        FK_NAME, 'document_categories', 'document_groups', ['group_id'], ['id'], ondelete='CASCADE'
    )
    op.drop_index('code', table_name='document_categories')
    op.drop_column('document_categories', 'code')
    _copy_categories_into_groups()


def downgrade() -> None:
    # Chỉ khôi phục cấu trúc bảng: danh mục đã tách theo nhóm vẫn giữ nguyên từng dòng (không gộp lại)
    op.add_column('document_categories', sa.Column('code', mysql.VARCHAR(length=50), nullable=True))
    op.execute("UPDATE document_categories SET code = CONCAT('CAT', id)")
    op.alter_column('document_categories', 'code', existing_type=mysql.VARCHAR(length=50), nullable=False)
    op.create_index('code', 'document_categories', ['code'], unique=True)
    op.drop_constraint(FK_NAME, 'document_categories', type_='foreignkey')
    op.drop_index(op.f('ix_document_categories_group_id'), table_name='document_categories')
    op.drop_column('document_categories', 'is_default')
    op.drop_column('document_categories', 'group_id')
