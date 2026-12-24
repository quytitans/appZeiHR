"""tài khoản đăng nhập = mã nhân viên; email chỉ còn là thông tin liên hệ

users.email -> users.username (nhân viên: đổi giá trị thành mã NV; tài khoản hệ thống giữ nguyên)
employees.company_email -> employees.email, bỏ unique

Revision ID: a5d3c7e81b20
Revises: e91b594784ac
Create Date: 2026-12-24 21:40:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a5d3c7e81b20"
down_revision: Union[str, None] = "e91b594784ac"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("ix_users_email", table_name="users")
    op.alter_column("users", "email", new_column_name="username", existing_type=sa.String(255), existing_nullable=False)
    op.execute("UPDATE users u JOIN employees e ON e.user_id = u.id SET u.username = e.employee_code")
    op.create_index("ix_users_username", "users", ["username"], unique=True)

    op.drop_index("company_email", table_name="employees")
    op.alter_column("employees", "company_email", new_column_name="email", existing_type=sa.String(255), existing_nullable=True)


def downgrade() -> None:
    # Email giờ cho phép trùng: phải dọn trùng trước khi tạo lại unique, nếu không lệnh dưới báo lỗi
    op.alter_column("employees", "email", new_column_name="company_email", existing_type=sa.String(255), existing_nullable=True)
    op.create_index("company_email", "employees", ["company_email"], unique=True)

    op.drop_index("ix_users_username", table_name="users")
    # Nhân viên không có email thì giữ mã NV làm giá trị đăng nhập
    op.execute(
        "UPDATE users u JOIN employees e ON e.user_id = u.id SET u.username = COALESCE(e.company_email, u.username)"
    )
    op.alter_column("users", "username", new_column_name="email", existing_type=sa.String(255), existing_nullable=False)
    op.create_index("ix_users_email", "users", ["email"], unique=True)
