"""dev request: trạng thái Từ chối + lý do từ chối

Revision ID: 7c4e2a9d1f35
Revises: 521b4fea2237
Create Date: 2026-12-23 00:10:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "7c4e2a9d1f35"
down_revision: Union[str, None] = "521b4fea2237"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_STATUS = sa.Enum("NEW", "IN_PROGRESS", "DONE", name="devrequeststatus")
NEW_STATUS = sa.Enum("NEW", "IN_PROGRESS", "DONE", "REJECTED", name="devrequeststatus")


def upgrade() -> None:
    # Autogenerate không phát hiện thêm giá trị ENUM -> viết tay
    op.alter_column(
        "dev_requests",
        "status",
        existing_type=OLD_STATUS,
        type_=NEW_STATUS,
        existing_nullable=False,
        existing_server_default="NEW",
    )
    op.add_column("dev_requests", sa.Column("reject_reason", sa.Text(), nullable=True))


def downgrade() -> None:
    # Bản cũ không có "Từ chối": đưa các đề xuất bị từ chối về "Đã xử lý" trước khi thu hẹp ENUM
    op.execute("UPDATE dev_requests SET status = 'DONE' WHERE status = 'REJECTED'")
    op.drop_column("dev_requests", "reject_reason")
    op.alter_column(
        "dev_requests",
        "status",
        existing_type=NEW_STATUS,
        type_=OLD_STATUS,
        existing_nullable=False,
        existing_server_default="NEW",
    )
