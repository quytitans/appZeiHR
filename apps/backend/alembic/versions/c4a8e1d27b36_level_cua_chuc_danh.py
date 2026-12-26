"""level cua chuc danh

Revision ID: c4a8e1d27b36
Revises: 9c2d51f0a7e4
Create Date: 2026-12-26 15:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c4a8e1d27b36'
down_revision: Union[str, None] = '9c2d51f0a7e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Mọi chức danh bắt đầu là Nhân viên; gán level theo bảng quy đổi bằng scripts/seed_position_levels.py
    op.add_column(
        'positions',
        sa.Column(
            'level',
            sa.Enum('STAFF', 'TEAM_LEAD', 'DEPARTMENT_HEAD', 'DIRECTOR', 'CEO', name='positionlevel'),
            server_default='STAFF',
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column('positions', 'level')
