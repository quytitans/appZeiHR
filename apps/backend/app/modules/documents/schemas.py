from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.document import DocumentStatus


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


class DocumentGroupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    description: str | None
    document_count: int = 0
    # True khi nhóm đang giới hạn người xem (có ít nhất 1 chức danh/tài khoản được chọn)
    is_restricted: bool = False
    # True khi nhóm bị chặn hoàn toàn (nút "Chặn tất cả") - ưu tiên cao hơn is_restricted
    is_blocked: bool = False


class DocumentGroupIn(BaseModel):
    """Dùng cho cả thêm mới và sửa nhóm nghiệp vụ."""

    name: str = Field(max_length=255)
    description: str | None = Field(None, max_length=1000)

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
    status: DocumentStatus
    created_at: datetime
    updated_at: datetime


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
