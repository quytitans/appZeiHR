"""CHỈ MÁY DEV (APP_ENV=local): đăng nhập nhanh vào bất kỳ tài khoản nào để test theo từng người.

Router này không được gắn vào app ở dev/product (app/main.py). Mọi lần gọi còn phải kèm mật khẩu admin của DB
local (VITE_DEV_ADMIN_PASSWORD trong .env), nên máy khác cùng mạng không tự vào được.
Không đọc hay đổi mật khẩu của ai. Khi hoàn thiện app: xóa cùng DevRoleSwitcher.tsx.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import DEV_SWITCH_CLAIM, create_access_token, verify_password
from app.db.session import get_db
from app.models.personnel import Department, Employee, Position
from app.models.user import PRIMARY_ADMIN_USERNAME, Role, User
from app.modules.auth.schemas import Token

router = APIRouter(prefix="/dev-tools", tags=["dev-tools"])


class DevKeyIn(BaseModel):
    admin_password: str = Field(min_length=1, max_length=128)


class DevSwitchIn(DevKeyIn):
    user_id: int


class DevAccountOut(BaseModel):
    id: int
    username: str
    role: Role
    full_name: str | None = None
    position_title: str | None = None
    department_name: str | None = None


def _check(db: Session, admin_password: str) -> None:
    # Chốt thứ 2, phòng khi router bị gắn nhầm ở môi trường khác
    if not settings.is_local:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    admin = db.query(User).filter(User.username == PRIMARY_ADMIN_USERNAME, User.role == Role.SYSTEM_ADMIN).first()
    if admin is None or not admin.is_active or not verify_password(admin_password, admin.hashed_password):
        # 403 chứ không 401: frontend gặp 401 là tự đăng xuất phiên đang dùng
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="VITE_DEV_ADMIN_PASSWORD trong .env không khớp mật khẩu admin của DB local",
        )


@router.post("/accounts", response_model=list[DevAccountOut])
def list_accounts(payload: DevKeyIn, db: Session = Depends(get_db)):
    """Mọi tài khoản đang hoạt động (tài khoản bị khóa không đăng nhập được nên không liệt kê)."""
    _check(db, payload.admin_password)
    rows = (
        db.query(User, Employee.full_name, Position.title, Department.name)
        .outerjoin(Employee, Employee.user_id == User.id)
        .outerjoin(Position, Position.id == Employee.position_id)
        .outerjoin(Department, Department.id == Employee.department_id)
        .filter(User.is_active.is_(True))
        .order_by(User.role != Role.SYSTEM_ADMIN, func.coalesce(Employee.full_name, User.username))
        .all()
    )
    return [
        DevAccountOut(
            id=u.id, username=u.username, role=u.role, full_name=name, position_title=title, department_name=dept
        )
        for u, name, title, dept in rows
    ]


@router.post("/switch", response_model=Token)
def switch_account(payload: DevSwitchIn, db: Session = Depends(get_db)):
    _check(db, payload.admin_password)
    user = db.get(User, payload.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tài khoản không còn hoạt động")
    return Token(
        access_token=create_access_token(
            subject=str(user.id), extra_claims={"role": user.role.value, DEV_SWITCH_CLAIM: True}
        )
    )
