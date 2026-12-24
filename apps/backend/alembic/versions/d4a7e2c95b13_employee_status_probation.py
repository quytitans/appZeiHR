"""trạng thái nhân sự: bỏ "đang nghỉ" (ON_LEAVE), thêm "đang thử việc" (PROBATION)

Người đang ON_LEAVE chuyển về ACTIVE (nghỉ phép vẫn là đang làm việc). Downgrade: PROBATION về ACTIVE.

Revision ID: d4a7e2c95b13
Revises: c1f08b6d42e7
Create Date: 2026-12-24
"""
from typing import Sequence, Union

from alembic import op


revision: str = "d4a7e2c95b13"
down_revision: Union[str, None] = "c1f08b6d42e7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("UPDATE employees SET status = 'ACTIVE', updated_at = updated_at WHERE status = 'ON_LEAVE'")
    op.execute("ALTER TABLE employees MODIFY status ENUM('ACTIVE','PROBATION','TERMINATED') NOT NULL")


def downgrade() -> None:
    op.execute("UPDATE employees SET status = 'ACTIVE', updated_at = updated_at WHERE status = 'PROBATION'")
    op.execute("ALTER TABLE employees MODIFY status ENUM('ACTIVE','ON_LEAVE','TERMINATED') NOT NULL")
