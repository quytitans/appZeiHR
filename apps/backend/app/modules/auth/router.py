from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.common.deps import get_current_user
from app.core.security import create_access_token, verify_password
from app.db.session import get_db
from app.models.user import User
from app.modules.attendance.service import approval_level_of
from app.modules.auth.schemas import MyProfileOut, PersonBriefOut, Token, UserOut
from app.modules.personnel import service as personnel_service
from app.modules.personnel.schemas import EmployeeOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Email hoặc mật khẩu không đúng"
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tài khoản đã bị khóa")

    access_token = create_access_token(subject=str(user.id), extra_claims={"role": user.role.value})
    return Token(access_token=access_token)


@router.get("/me", response_model=UserOut)
def read_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/me/profile", response_model=MyProfileOut)
def read_my_profile(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Hồ sơ của chính mình - không cần quyền chức năng "Hồ sơ nhân sự"."""
    employee = personnel_service.get_employee(db, current_user.employee.id) if current_user.employee else None
    return MyProfileOut(
        email=current_user.email,
        role=current_user.role,
        employee=EmployeeOut.model_validate(employee) if employee else None,
        manager=PersonBriefOut.model_validate(employee.manager) if employee and employee.manager else None,
        approval_level=approval_level_of(employee) if employee else None,
    )
