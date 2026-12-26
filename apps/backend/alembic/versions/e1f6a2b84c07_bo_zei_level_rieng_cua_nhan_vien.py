"""bo zei level rieng cua nhan vien (lay lai theo chuc danh)

Revision ID: e1f6a2b84c07
Revises: d7b3f0c95e12
Create Date: 2026-12-26 20:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e1f6a2b84c07'
down_revision: Union[str, None] = 'd7b3f0c95e12'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Zei Level của nhân viên suy ra từ positions.level (vẫn giữ đủ giá trị), không lưu riêng nữa
    op.drop_column('employees', 'level')


def downgrade() -> None:
    op.add_column(
        'employees',
        sa.Column(
            'level',
            sa.Enum('STAFF', 'TEAM_LEAD', 'DEPARTMENT_HEAD', 'DIRECTOR', 'CEO', name='positionlevel'),
            nullable=True,
        ),
    )
    op.execute(
        "UPDATE employees e JOIN positions p ON p.id = e.position_id "
        "SET e.level = p.level, e.updated_at = e.updated_at"
    )
