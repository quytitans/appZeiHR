"""Seed dữ liệu ban đầu: 1 tài khoản System Admin mặc định + (chỉ khi DB mới) phân quyền mặc định
System Admin + CEO cho mọi chỗ có nút Phân quyền (scripts/seed_access_defaults.py).

Schema DB được quản lý bằng Alembic migration (`alembic upgrade head`), KHÔNG dùng
`Base.metadata.create_all()` nữa - xem alembic/versions/. Script này chỉ seed dữ liệu.

Chạy: python scripts/seed.py
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.config import settings
from app.core.security import hash_password
from app.db.base import Base  # noqa: F401 - import chuẩn hóa toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.user import Role, User
from scripts.seed_access_defaults import apply_access_defaults

DEFAULT_ADMIN_USERNAME = "admin"
DEFAULT_ADMIN_PASSWORD = "Admin@123"


def main() -> None:
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.username == DEFAULT_ADMIN_USERNAME).first()
        if existing:
            print(f"System Admin đã tồn tại: {DEFAULT_ADMIN_USERNAME}")
            return

        # Server (dev/product): mật khẩu admin ban đầu do deploy/setup-env.sh sinh ngẫu nhiên vào .env, KHÔNG in
        # ra log. Product bắt buộc có - không bao giờ tạo admin với mật khẩu mặc định công khai trong README.
        password = os.environ.get("ADMIN_INITIAL_PASSWORD", "").strip()
        if not password:
            if settings.is_product:
                raise SystemExit("Thiếu ADMIN_INITIAL_PASSWORD trong .env - không tạo admin mật khẩu mặc định trên product.")
            password = DEFAULT_ADMIN_PASSWORD
        admin = User(
            username=DEFAULT_ADMIN_USERNAME,
            hashed_password=hash_password(password),
            role=Role.SYSTEM_ADMIN,
            is_active=True,
        )
        db.add(admin)
        db.commit()
        shown = DEFAULT_ADMIN_PASSWORD if password == DEFAULT_ADMIN_PASSWORD else "(ADMIN_INITIAL_PASSWORD trong .env)"
        print(f"Đã tạo System Admin: {DEFAULT_ADMIN_USERNAME} / {shown}")

        # DB mới (vừa tạo admin lần đầu): mọi chỗ có nút Phân quyền mặc định = System Admin + CEO
        keys_done, groups_done = apply_access_defaults(db)
        db.commit()
        print(f"Đã seed phân quyền mặc định (System Admin + CEO): {keys_done} chức năng / quyền phụ, {groups_done} nhóm.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
