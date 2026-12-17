from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.document import DocumentStatus


class DocumentCategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str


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


class IssuedDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    category: DocumentCategoryOut
    group_id: int | None
    file_name: str
    file_url: str
    status: DocumentStatus
    created_at: datetime
    updated_at: datetime


class IssuedDocumentPageOut(BaseModel):
    items: list[IssuedDocumentOut]
    total: int
    page: int
    page_size: int
