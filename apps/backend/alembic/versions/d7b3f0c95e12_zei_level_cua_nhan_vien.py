"""zei level cua nhan vien

Revision ID: d7b3f0c95e12
Revises: c4a8e1d27b36
Create Date: 2026-12-26 19:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7b3f0c95e12'
down_revision: Union[str, None] = 'c4a8e1d27b36'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'employees',
        sa.Column(
            'level',
            sa.Enum('STAFF', 'TEAM_LEAD', 'DEPARTMENT_HEAD', 'DIRECTOR', 'CEO', name='positionlevel'),
            nullable=True,
        ),
    )
    # Trước đây level lấy theo chức danh -> người đang có giữ nguyên level đang hiển thị (không đổi updated_at)
    op.execute(
        "UPDATE employees e JOIN positions p ON p.id = e.position_id "
        "SET e.level = p.level, e.updated_at = e.updated_at"
    )


def downgrade() -> None:
    op.drop_column('employees', 'level')
