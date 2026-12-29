from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.common.access import can_view_personnel_detail
from app.common.deps import get_current_user
from app.core.config import settings
from app.core.security import (
    create_access_token,
    hash_password,
    password_policy_errors,
    verify_password,
)
from app.db.session import get_db
from app.models.user import User
from app.modules.attendance.service import approval_level_of
from app.modules.auth.schemas import ChangePasswordIn, MyProfileOut, PersonBriefOut, Token, UserOut
from app.modules.personnel import service as personnel_service
from app.modules.personnel.router import avatar_response, replace_avatar
from app.modules.personnel.schemas import EmployeeOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == form_data.username.strip()).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Tài khoản hoặc mật khẩu không đúng"
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tài khoản đã bị khóa")

    access_token = create_access_token(subject=str(user.id), extra_claims={"role": user.role.value})
    return Token(access_token=access_token)


@router.get("/me", response_model=UserOut)
def read_me(request: Request, current_user: User = Depends(get_current_user)):
    me = UserOut.model_validate(current_user)
    # View By, hoặc vào thử bằng ô "Dev · đổi tài khoản" (chỉ local): không hiện màn bắt đổi mật khẩu
    trying = request.state.view_as or request.state.dev_switch
    return me.model_copy(update={"must_change_password": False}) if trying else me


@router.get("/me/profile", response_model=MyProfileOut)
def read_my_profile(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Hồ sơ của chính mình - không cần quyền chức năng "Hồ sơ nhân sự"."""
    employee = personnel_service.get_employee(db, current_user.employee.id) if current_user.employee else None
    profile = EmployeeOut.model_validate(employee) if employee else None
    if profile and not can_view_personnel_detail(db, current_user):
        profile = profile.model_copy(update={field: None for field in personnel_service.INTERNAL_FIELDS})
    return MyProfileOut(
        username=current_user.username,
        role=current_user.role,
        is_primary_admin=current_user.is_primary_admin,
        employee=profile,
        manager=PersonBriefOut.model_validate(employee.manager) if employee and employee.manager else None,
        approval_level=approval_level_of(employee) if employee else None,
    )


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    payload: ChangePasswordIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tự đổi mật khẩu: nhập mật khẩu cũ + mật khẩu mới 2 lần. Dùng cả cho lần đăng nhập đầu
    (bắt buộc đổi mật khẩu mặc định) - đổi xong thì tắt cờ must_change_password."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mật khẩu hiện tại không đúng")
    if payload.new_password != payload.confirm_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mật khẩu nhập lại không khớp")
    errors = password_policy_errors(payload.new_password)
    if errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu mới chưa đạt yêu cầu: " + ", ".join(errors) + ".",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Mật khẩu mới phải khác mật khẩu hiện tại"
        )
    if payload.new_password == settings.DEFAULT_ACCOUNT_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Không được dùng lại mật khẩu mặc định"
        )
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.must_change_password = False
    db.commit()


# ---------- Ảnh đại diện của chính mình (trang cá nhân) ----------


def _my_employee(current_user: User):
    if current_user.employee is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tài khoản chưa liên kết hồ sơ nhân viên")
    return current_user.employee


@router.get("/me/avatar")
def read_my_avatar(current_user: User = Depends(get_current_user)):
    return avatar_response(_my_employee(current_user).avatar_file)


@router.put("/me/avatar", status_code=status.HTTP_204_NO_CONTENT)
def upload_my_avatar(
    file: UploadFile = File(...), db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    replace_avatar(db, _my_employee(current_user), file)


@router.delete("/me/avatar", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_avatar(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    replace_avatar(db, _my_employee(current_user), None)
