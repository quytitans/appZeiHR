from pydantic import BaseModel


class AccessRule(BaseModel):
    """Phân quyền xem 1 đối tượng. Cả 2 danh sách rỗng = tất cả được xem.

    is_blocked=True ghi đè 2 danh sách trên: không ai xem được trừ ACCESS_ADMIN_ROLES."""

    position_ids: list[int] = []
    user_ids: list[int] = []
    is_blocked: bool = False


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
    # Cả 2 cờ dưới đây chỉ có ý nghĩa với admin (người thấy nút Phân quyền)
    is_restricted: bool
    is_blocked: bool = False
