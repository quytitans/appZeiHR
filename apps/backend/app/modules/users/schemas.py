from pydantic import BaseModel, ConfigDict, Field

# Không nhận dạng email (không có @)
USERNAME = dict(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9._-]+$")


class AdminCreate(BaseModel):
    username: str = Field(**USERNAME)
    password: str = Field(min_length=1, max_length=72)  # bcrypt chỉ dùng 72 byte đầu


class AdminUpdate(BaseModel):
    """Chỉ ghi trường được gửi lên."""

    username: str | None = Field(default=None, **USERNAME)
    password: str | None = Field(default=None, min_length=1, max_length=72)
    is_active: bool | None = None


class AdminOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    is_active: bool
    must_change_password: bool
