"""tài khoản System Admin mặc định: admin@hrm.local -> admin (tài khoản đăng nhập không còn là email)

Revision ID: c1f08b6d42e7
Revises: a5d3c7e81b20
Create Date: 2026-12-24 22:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c1f08b6d42e7"
down_revision: Union[str, None] = "a5d3c7e81b20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _rename(old: str, new: str) -> None:
    # Tên mới đã có người dùng thì giữ nguyên, không làm hỏng migration vì trùng unique
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT 1 FROM users WHERE username = :new"), {"new": new}).first() is None:
        bind.execute(sa.text("UPDATE users SET username = :new WHERE username = :old"), {"new": new, "old": old})


def upgrade() -> None:
    _rename("admin@hrm.local", "admin")


def downgrade() -> None:
    _rename("admin", "admin@hrm.local")
