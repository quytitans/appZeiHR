"""Quản lý các tài khoản admin khác (Trang cá nhân của admin chính).

Mọi API ở đây chỉ admin chính gọi được. Admin chính không nằm trong danh sách và không sửa / khóa / xóa được qua đây;
model User còn chặn thêm 1 lớp lúc ghi DB. Admin khác có đủ quyền System Admin, trừ việc quản lý admin.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common.deps import require_primary_admin
from app.core.config import settings
from app.core.security import hash_password, password_policy_errors
from app.db.session import get_db
from app.models.user import PRIMARY_ADMIN_USERNAME, Role, User
from app.modules.users.schemas import AdminCreate, AdminOut, AdminUpdate

router = APIRouter(prefix="/users/admins", tags=["users"], dependencies=[Depends(require_primary_admin)])

USERNAME_TAKEN = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tên tài khoản này đã có người dùng")


def _other_admins(db: Session):
    return db.query(User).filter(User.role == Role.SYSTEM_ADMIN, User.username != PRIMARY_ADMIN_USERNAME)


def _get_or_404(db: Session, user_id: int) -> User:
    user = _other_admins(db).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài khoản admin này")
    return user


def _hash_checked(password: str) -> str:
    if errors := password_policy_errors(password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Mật khẩu chưa đạt yêu cầu: " + ", ".join(errors) + "."
        )
    if password == settings.DEFAULT_ACCOUNT_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không dùng mật khẩu mặc định của nhân viên cho tài khoản admin",
        )
    return hash_password(password)


def _assert_username_free(db: Session, username: str, exclude_id: int | None = None) -> None:
    # MySQL so sánh không phân biệt hoa thường: "AdminZei" và "adminzei" là 1 tài khoản
    query = db.query(User.id).filter(User.username == username)
    if exclude_id is not None:
        query = query.filter(User.id != exclude_id)
    if query.first():
        raise USERNAME_TAKEN


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:  # 2 request cùng đặt 1 tên
        db.rollback()
        raise USERNAME_TAKEN from exc


@router.get("", response_model=list[AdminOut])
def list_admins(db: Session = Depends(get_db)):
    return _other_admins(db).order_by(User.username).all()


@router.post("", response_model=AdminOut, status_code=status.HTTP_201_CREATED)
def create_admin(payload: AdminCreate, db: Session = Depends(get_db)):
    _assert_username_free(db, payload.username)
    user = User(
        username=payload.username,
        hashed_password=_hash_checked(payload.password),
        role=Role.SYSTEM_ADMIN,
        must_change_password=True,
    )
    db.add(user)
    _commit(db)
    return user


@router.patch("/{user_id}", response_model=AdminOut)
def update_admin(user_id: int, payload: AdminUpdate, db: Session = Depends(get_db)):
    """Đổi tên tài khoản, đặt lại mật khẩu (bắt đổi ở lần dùng tới), khóa / mở khóa. Khóa có hiệu lực ngay."""
    user = _get_or_404(db, user_id)
    if payload.username is not None:
        _assert_username_free(db, payload.username, exclude_id=user.id)
        user.username = payload.username
    if payload.password is not None:
        user.hashed_password = _hash_checked(payload.password)
        user.must_change_password = True
    if payload.is_active is not None:
        user.is_active = payload.is_active
    _commit(db)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin(user_id: int, db: Session = Depends(get_db)):
    """Xóa hẳn tài khoản. Tài liệu, đề thi... người đó đã tạo vẫn còn (chỉ mất tên người tạo)."""
    user = _get_or_404(db, user_id)
    if user.employee is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Tài khoản đang gắn với hồ sơ nhân viên nên không xóa được. Có thể khóa tài khoản thay thế.",
        )
    db.delete(user)
    db.commit()
