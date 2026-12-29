from pydantic import BaseModel

from app.models.personnel import PositionLevel


class AccessRule(BaseModel):
    """Phân quyền xem 1 đối tượng. Cả 4 danh sách rỗng = tất cả được xem.

    is_blocked=True ghi đè các danh sách trên: không ai xem được trừ ACCESS_ADMIN_ROLES."""

    position_ids: list[int] = []
    user_ids: list[int] = []
    department_ids: list[int] = []
    levels: list[PositionLevel] = []  # Zei Level của chức danh đang giữ
    is_blocked: bool = False


class AccessPositionOption(BaseModel):
    id: int
    title: str
    level: PositionLevel  # để popup tick sẵn chức danh thuộc Zei Level đang chọn


class AccessDepartmentOption(BaseModel):
    id: int
    name: str


class AccessAccountOption(BaseModel):
    id: int
    username: str
    full_name: str | None
    position_title: str | None
    # Để popup tick sẵn người được quyền nhờ phòng ban / chức danh / Zei Level đang chọn
    position_id: int | None
    position_level: PositionLevel | None
    department_id: int | None


class AccessOptions(BaseModel):
    departments: list[AccessDepartmentOption]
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
    department_ids: list[int]
    levels: list[PositionLevel]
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
    departments: list[AccessDepartmentOption]
    positions: list[AccessPositionOption]
    accounts: list[OverviewAccount]


class VisibleModuleOut(BaseModel):
    key: str
    # Cả 2 cờ dưới đây chỉ có ý nghĩa với admin (người thấy nút Phân quyền)
    is_restricted: bool
    is_blocked: bool = False
    # Chức năng mà phân quyền = quyền quản lý (MANAGED_MODULE_KEYS): người dùng hiện tại có quản lý được không
    can_manage: bool = False
