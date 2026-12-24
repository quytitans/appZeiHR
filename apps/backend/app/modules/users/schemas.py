from pydantic import BaseModel, ConfigDict, Field

from app.models.user import Role


class UserCreate(BaseModel):
    # Không nhận dạng email (không có @)
    username: str = Field(min_length=1, max_length=255, pattern=r"^[A-Za-z0-9._-]+$")
    password: str
    role: Role = Role.EMPLOYEE


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: Role
    is_active: bool
