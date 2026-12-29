from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.document import DocumentStatus
from app.models.personnel import PositionLevel


class DocumentCategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    # Danh mục "Khác" của nhóm: không sửa/xóa được, nhận tài liệu của danh mục bị xóa
    is_default: bool


class DocumentCategoryWithCountOut(DocumentCategoryOut):
    # Số tài liệu đang hiển thị (không tính tài liệu trong Lưu trữ)
    document_count: int = 0


class DocumentCategoryIn(BaseModel):
    """Dùng cho cả thêm mới và đổi tên danh mục."""

    name: str = Field(max_length=255)

    @field_validator("name")
    @classmethod
    def _name_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Tên danh mục không được để trống")
        return value


class CategoryDeleteOut(BaseModel):
    # Số tài liệu (gồm cả tài liệu trong Lưu trữ) đã chuyển sang danh mục mặc định
    moved_count: int
    default_category_name: str


# Chỉ màu lạnh (user chốt). Khớp GROUP_COLORS ở frontend (features/documents/groupColors.ts)
GroupColor = Literal["brand", "blue", "sky", "cyan", "teal", "emerald", "green", "indigo", "violet", "slate"]


class DocumentGroupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    description: str | None
    color: str = "brand"
    document_count: int = 0
    # True khi nhóm đang giới hạn người xem (có ít nhất 1 chức danh/tài khoản được chọn)
    is_restricted: bool = False
    # True khi nhóm bị chặn hoàn toàn (nút "Chặn tất cả") - ưu tiên cao hơn is_restricted
    is_blocked: bool = False


class DocumentGroupIn(BaseModel):
    """Dùng cho cả thêm mới và sửa nhóm nghiệp vụ."""

    name: str = Field(max_length=255)
    description: str | None = Field(None, max_length=1000)
    color: GroupColor = "brand"

    @field_validator("name")
    @classmethod
    def _name_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Tên nhóm nghiệp vụ không được để trống")
        return value

    @field_validator("description")
    @classmethod
    def _blank_to_none(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


class IssuedDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    category: DocumentCategoryOut
    group_id: int | None
    file_name: str
    # Dung lượng file (byte), None với tài liệu cũ chưa cập nhật
    file_size: int | None = None
    status: DocumentStatus
    created_at: datetime
    updated_at: datetime
    # Người đang xem đã ghim tài liệu này (chỉ danh sách tài liệu điền giá trị thật)
    is_favorite: bool = False
    # Đang giới hạn người xem ở cấp tài liệu (có danh sách chức danh/tài khoản riêng)
    is_restricted: bool = False
    # Khóa tạm thời: hiện tên nhưng không mở được (trừ admin và người upload)
    is_locked: bool = False
    locked_at: datetime | None = None
    lock_reason: str | None = None
    # Tên người khóa / người upload (đặt tên khác relationship locked_by/uploaded_by của model)
    locked_by_name: str | None = None
    uploaded_by_name: str | None = None
    # Người đang xem được đổi phân quyền xem / khóa tài liệu này (System Admin hoặc người upload)
    can_manage: bool = False
    # Người đang xem mở (xem trước / tải / chia sẻ) được không - False khi đang khóa với họ
    can_open: bool = True


class IssuedDocumentDetailOut(IssuedDocumentOut):
    """1 tài liệu mở từ link chia sẻ nội bộ."""

    group_name: str | None


class DocumentShortcutOut(BaseModel):
    """1 dòng ở mục Đã ghim / Xem gần đây."""

    id: int
    title: str
    file_name: str
    file_size: int | None
    group_id: int | None
    group_name: str | None
    is_favorite: bool
    is_locked: bool = False
    lock_reason: str | None = None
    can_open: bool = True
    # Lúc ghim (Đã ghim) hoặc lần xem gần nhất (Xem gần đây)
    at: datetime


class DocumentShortcutsOut(BaseModel):
    favorites: list[DocumentShortcutOut]
    recent: list[DocumentShortcutOut]


class DocumentUpdateOut(BaseModel):
    document: IssuedDocumentOut
    # Có khi đã thay file nhưng không xóa được file cũ trên Drive (cần xóa tay)
    warning: str | None = None


class IssuedDocumentPageOut(BaseModel):
    items: list[IssuedDocumentOut]
    total: int
    page: int
    page_size: int


class UploadConfigOut(BaseModel):
    """Giới hạn upload để giao diện kiểm tra trước và chia lượt tải."""

    can_upload: bool
    # 2 cờ phân quyền upload, chỉ có ý nghĩa với admin (người thấy nút Phân quyền)
    is_restricted: bool
    is_blocked: bool
    # False khi backend chưa được cấu hình Google Drive
    is_ready: bool
    max_files: int
    concurrency: int
    max_size_mb: int
    extensions: list[str]


class ArchiveItemOut(BaseModel):
    """1 mục trong Lưu trữ: cả nhóm nghiệp vụ (thư mục) hoặc 1 tài liệu bị xóa riêng lẻ."""

    kind: Literal["group", "document"]
    id: int
    name: str
    description: str | None
    # Số tài liệu nằm trong thư mục - chỉ có với kind="group"
    document_count: int | None = None
    # File đính kèm và nhóm chứa ban đầu - chỉ có với kind="document"
    file_name: str | None = None
    file_size: int | None = None
    origin_group_name: str | None = None
    # Nhóm chứa ban đầu cũng đang nằm trong Lưu trữ
    origin_group_deleted: bool = False
    deleted_at: datetime
    deleted_by: str | None


class ArchiveInfoOut(BaseModel):
    """Thông tin cho thẻ Lưu trữ ở màn chọn nhóm."""

    item_count: int
    is_restricted: bool
    is_blocked: bool


class DocumentBulkDeleteIn(BaseModel):
    """Danh sách tài liệu chuyển vào Lưu trữ cùng lúc (xóa nhiều trên bảng tài liệu)."""

    document_ids: list[int] = Field(..., min_length=1, max_length=500)


class DocumentLockIn(BaseModel):
    reason: str = Field(max_length=1000)

    @field_validator("reason")
    @classmethod
    def _reason_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Cần nhập lý do khóa")
        return value


class DocumentBulkAccessIn(BaseModel):
    """Đặt phân quyền xem cho nhiều tài liệu. replace: ghi đè danh sách cũ; add: thêm vào danh sách cũ.
    replace với các danh sách rỗng = đưa về "theo nhóm"."""

    document_ids: list[int] = Field(..., min_length=1, max_length=500)
    position_ids: list[int] = Field(default_factory=list)
    user_ids: list[int] = Field(default_factory=list)
    department_ids: list[int] = Field(default_factory=list)
    levels: list[PositionLevel] = Field(default_factory=list)
    mode: Literal["replace", "add"] = "replace"


class DocumentBulkLockIn(DocumentLockIn):
    document_ids: list[int] = Field(..., min_length=1, max_length=500)


class DocumentBulkResultOut(BaseModel):
    """Thao tác hàng loạt: kiểm tra quyền từng tài liệu, tài liệu không có quyền thì bỏ qua."""

    updated: int
    skipped: int


class RestoreIn(BaseModel):
    """Cách xử lý khi tên nhóm cần khôi phục đã bị nhóm khác dùng; để trống cả 2 ở lần gọi đầu."""

    # Chuyển tài liệu vào nhóm đang có này
    merge_into_group_id: int | None = None
    # Hoặc khôi phục dưới tên nhóm khác
    new_group_name: str | None = Field(None, max_length=255)

    @field_validator("new_group_name")
    @classmethod
    def _name_not_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Tên nhóm nghiệp vụ không được để trống")
        return value

    @model_validator(mode="after")
    def _only_one_option(self) -> "RestoreIn":
        if self.merge_into_group_id is not None and self.new_group_name is not None:
            raise ValueError("Chỉ được chọn 1 cách xử lý trùng tên")
        return self


class RestoreOut(BaseModel):
    # Nhóm chứa tài liệu sau khi khôi phục (None: tài liệu cũ chưa gán nhóm)
    group_name: str | None
