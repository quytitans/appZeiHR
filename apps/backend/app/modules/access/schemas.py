from pydantic import BaseModel


class AccessRule(BaseModel):
    """Phân quyền xem 1 đối tượng. Cả 2 danh sách rỗng = tất cả được xem."""

    position_ids: list[int] = []
    user_ids: list[int] = []


class AccessPositionOption(BaseModel):
    id: int
    title: str


class AccessAccountOption(BaseModel):
    id: int
    email: str
    full_name: str | None
    position_title: str | None


class AccessOptions(BaseModel):
    positions: list[AccessPositionOption]
    accounts: list[AccessAccountOption]


class VisibleModuleOut(BaseModel):
    key: str
    # Chỉ có ý nghĩa với admin (người thấy nút Phân quyền)
    is_restricted: bool
