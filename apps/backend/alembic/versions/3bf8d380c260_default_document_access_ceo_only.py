"""default document access ceo only

Cấu hình phân quyền ban đầu (seed cho mọi môi trường, kể cả production - xem DEPLOYMENT.md mục
"Cấu hình phân quyền mặc định"): mọi nhóm nghiệp vụ của Tài liệu văn bản ban hành và quyền upload
tài liệu chỉ dành cho System Admin + chức danh CEO.

Revision ID: 3bf8d380c260
Revises: d77f106da7df
Create Date: 2026-12-22

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3bf8d380c260'
down_revision: Union[str, None] = 'd77f106da7df'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Chức danh mặc định được xem mọi nhóm nghiệp vụ + được upload tài liệu (ngoài System Admin, vốn luôn có
# quyền). Phải khớp DEFAULT_DOCUMENT_POSITION_TITLE ở app/common/access.py.
DEFAULT_POSITION_TITLE = "CEO"
UPLOAD_KEY = "documents-upload"


def upgrade() -> None:
    """Chỉ áp cho nhóm / quyền CHƯA phân quyền gì (không đè cấu hình admin đã đặt) và nhóm chưa bị chặn.
    DB mới (production lần đầu) chưa có chức danh CEO -> tạo chức danh CEO (cấp duyệt CEO). Nhóm tạo sau
    này qua giao diện tự gán CEO ở create_group (app/modules/documents/router.py)."""
    conn = op.get_bind()
    find = sa.text("SELECT id FROM positions WHERE title = :title ORDER BY id LIMIT 1")
    position_id = conn.execute(find, {"title": DEFAULT_POSITION_TITLE}).scalar()
    if position_id is None:
        conn.execute(
            sa.text("INSERT INTO positions (title, approval_level, created_at, updated_at) VALUES (:title, :lvl, NOW(), NOW())"),
            {"title": DEFAULT_POSITION_TITLE, "lvl": "CEO"},
        )
        position_id = conn.execute(find, {"title": DEFAULT_POSITION_TITLE}).scalar()
    conn.execute(
        sa.text(
            """
            INSERT INTO document_group_positions (group_id, position_id)
            SELECT g.id, :pid FROM document_groups g
            WHERE g.is_blocked = 0
              AND NOT EXISTS (SELECT 1 FROM document_group_positions p WHERE p.group_id = g.id)
              AND NOT EXISTS (SELECT 1 FROM document_group_users u WHERE u.group_id = g.id)
            """
        ),
        {"pid": position_id},
    )
    has_upload_rule = conn.execute(
        sa.text(
            "SELECT (SELECT COUNT(*) FROM module_access_positions WHERE module_key = :k)"
            " + (SELECT COUNT(*) FROM module_access_users WHERE module_key = :k)"
        ),
        {"k": UPLOAD_KEY},
    ).scalar()
    if not has_upload_rule:
        conn.execute(
            sa.text("INSERT INTO module_access_positions (module_key, position_id) VALUES (:k, :pid)"),
            {"k": UPLOAD_KEY, "pid": position_id},
        )


def downgrade() -> None:
    # Dữ liệu cấu hình, không phải cấu trúc: không tự gỡ để tránh xóa nhầm phân quyền admin đặt sau này.
    pass
