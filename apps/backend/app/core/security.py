import re
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


PASSWORD_MIN_LENGTH = 8

# Token do ô "Dev · đổi tài khoản" cấp (chỉ máy dev, app/modules/dev_tools): vào thử tài khoản người khác nên
# không bắt đổi mật khẩu lần đầu. Ngoài môi trường local thì bị bỏ qua.
DEV_SWITCH_CLAIM = "dev_switch"


def is_dev_switch(payload: dict | None) -> bool:
    return settings.is_local and bool(payload and payload.get(DEV_SWITCH_CLAIM))


def get_default_account_password() -> str:
    """Mật khẩu mặc định của mọi tài khoản mới tạo; người dùng bắt buộc đổi ở lần đăng nhập đầu.
    Chỉ nằm trong .env của từng môi trường, không bao giờ ghi vào code / tài liệu (repo công khai)."""
    if not settings.DEFAULT_ACCOUNT_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Máy chủ chưa cấu hình mật khẩu mặc định (DEFAULT_ACCOUNT_PASSWORD trong .env)",
        )
    return settings.DEFAULT_ACCOUNT_PASSWORD


def password_policy_errors(password: str) -> list[str]:
    """Chính sách mật khẩu: >= 8 ký tự, có chữ hoa, chữ thường, chữ số và ký tự đặc biệt.
    Trả về danh sách điều kiện chưa đạt (rỗng = hợp lệ). Frontend kiểm tra y hệt ở
    src/lib/passwordPolicy.ts - sửa thì sửa cả 2 nơi."""
    errors = []
    if len(password) < PASSWORD_MIN_LENGTH:
        errors.append(f"tối thiểu {PASSWORD_MIN_LENGTH} ký tự")
    if not re.search(r"[A-Z]", password):
        errors.append("có chữ hoa")
    if not re.search(r"[a-z]", password):
        errors.append("có chữ thường")
    if not re.search(r"[0-9]", password):
        errors.append("có chữ số")
    if not re.search(r"[^A-Za-z0-9]", password):
        errors.append("có ký tự đặc biệt")
    return errors


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(subject: str, extra_claims: dict | None = None) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode = {"sub": subject, "exp": expire}
    if extra_claims:
        to_encode.update(extra_claims)
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
