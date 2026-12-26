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
    username: str
    full_name: str | None
    position_title: str | None


class AccessOptions(BaseModel):
    positions: list[AccessPositionOption]
    accounts: list[AccessAccountOption]


class OverviewRule(AccessRule):
    """Hiện trạng phân quyền 1 đối tượng ở trang Quản lý phân quyền, đọc thẳng từ DB."""

    # Đang đúng giá trị mặc định của đối tượng (giống nút "Reset về mặc định" sẽ lưu)
    is_default: bool


class OverviewKeyItem(BaseModel):
    """1 chức năng chính / quyền phụ lưu theo mã (module_access_*)."""

    key: str
    rule: OverviewRule


class OverviewGroupItem(BaseModel):
    id: int
    name: str
    document_count: int
    rule: OverviewRule


class OverviewDocumentItem(BaseModel):
    """Tài liệu có danh sách xem riêng hoặc đang khóa (tài liệu theo nhóm, không khóa thì không liệt kê)."""

    id: int
    title: str
    group_id: int | None
    group_name: str | None
    position_ids: list[int]
    user_ids: list[int]
    is_locked: bool
    lock_reason: str | None
    locked_by_name: str | None
    uploaded_by_name: str | None


class OverviewAccount(BaseModel):
    id: int
    label: str
    username: str
    is_active: bool


class AccessOverviewOut(BaseModel):
    modules: list[OverviewKeyItem]
    groups: list[OverviewGroupItem]
    documents: list[OverviewDocumentItem]
    # Để giao diện đổi id -> tên (gồm cả tài khoản đã khóa vẫn còn trong danh sách quyền)
    positions: list[AccessPositionOption]
    accounts: list[OverviewAccount]


class VisibleModuleOut(BaseModel):
    key: str
    # Cả 2 cờ dưới đây chỉ có ý nghĩa với admin (người thấy nút Phân quyền)
    is_restricted: bool
    is_blocked: bool = False
    # Chức năng mà phân quyền = quyền quản lý (MANAGED_MODULE_KEYS): người dùng hiện tại có quản lý được không
    can_manage: bool = False
