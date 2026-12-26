"""Đổi mật khẩu mặc định: tài khoản nào VẪN dùng mật khẩu mặc định cũ thì đặt sang DEFAULT_ACCOUNT_PASSWORD
mới trong .env và bắt đổi ở lần đăng nhập tới. Ai đã tự đổi mật khẩu thì không bị đụng tới.

Mật khẩu cũ đọc từ stdin (không ghi vào code, không để lộ trong danh sách tiến trình):
    ... | python scripts/rotate_default_password.py            # chỉ đếm, không ghi
    ... | python scripts/rotate_default_password.py --apply    # ghi DB

Chạy lại an toàn (lần 2 không còn ai dùng mật khẩu cũ).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import update

from app.core.config import settings
from app.core.security import get_default_account_password, hash_password, password_policy_errors, verify_password
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.user import User


def main() -> None:
    apply = "--apply" in sys.argv[1:]
    old = sys.stdin.readline().strip()
    new = get_default_account_password()
    if not old:
        raise SystemExit("Thiếu mật khẩu cũ ở stdin.")
    if old == new:
        raise SystemExit("Mật khẩu mới trùng mật khẩu cũ - kiểm tra DEFAULT_ACCOUNT_PASSWORD trong .env.")
    if errors := password_policy_errors(new):
        raise SystemExit("Mật khẩu mới chưa đạt yêu cầu: " + ", ".join(errors))

    db = SessionLocal()
    try:
        users = db.query(User).order_by(User.id).all()
        waiting = sum(u.must_change_password for u in users)
        matched = [u for u in users if verify_password(old, u.hashed_password)]
        changed_flag_off = [u.username for u in matched if not u.must_change_password]
        print(f"[{settings.APP_ENV}] {len(users)} tài khoản, {waiting} chưa đổi mật khẩu lần đầu, "
              f"{len(matched)} đang dùng mật khẩu mặc định cũ ({sum(u.is_active for u in matched)} đang hoạt động).")
        if changed_flag_off:
            print("Dùng mật khẩu cũ dù không bị bắt đổi:", ", ".join(changed_flag_off))
        if not apply:
            print("Chạy thử - chưa ghi gì. Thêm --apply để ghi.")
            return
        # Băm trước (chậm) rồi mới ghi, để không giữ khóa bảng users lâu
        hashes = [hash_password(new) for _ in matched]
        done = 0
        for user, hashed in zip(matched, hashes):
            # Chỉ ghi khi mật khẩu vẫn như lúc đọc: người dùng có thể vừa tự đổi trong lúc script chạy
            done += db.execute(
                update(User)
                .where(User.id == user.id, User.hashed_password == user.hashed_password)
                .values(hashed_password=hashed, must_change_password=True)
                .execution_options(synchronize_session=False)
            ).rowcount
        db.commit()
        print(f"Đã đặt mật khẩu mặc định mới cho {done} tài khoản.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
