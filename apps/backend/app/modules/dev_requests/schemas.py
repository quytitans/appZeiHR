from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.dev_request import DevRequestKind, DevRequestPriority, DevRequestStatus


class DevRequestIn(BaseModel):
    """Gửi / sửa đề xuất. status chỉ System Admin được đặt (người khác gửi lên bị bỏ qua)."""

    kind: DevRequestKind
    title: str = Field(max_length=255)
    description: str = Field(max_length=10000)
    priority: DevRequestPriority = DevRequestPriority.MEDIUM
    status: DevRequestStatus | None = None
    # Bắt buộc khi status = rejected (kiểm tra ở router)
    reject_reason: str | None = Field(None, max_length=5000)

    @field_validator("title", "description")
    @classmethod
    def _required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Không được để trống")
        return value


class DevRequestStatusIn(BaseModel):
    status: DevRequestStatus
    # Bắt buộc khi status = rejected
    reject_reason: str | None = Field(None, max_length=5000)


class DevRequestImageOut(BaseModel):
    """Không trả drive_file_id: ảnh chỉ xem qua GET /dev-requests/{id}/images/{image_id}."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    file_name: str


class DevRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: DevRequestKind | None
    title: str
    description: str
    priority: DevRequestPriority
    status: DevRequestStatus
    reject_reason: str | None = None
    images: list[DevRequestImageOut] = []
    created_at: datetime
    updated_at: datetime
    created_by_name: str | None = None
    created_by_username: str | None = None
    # Sửa nội dung: chỉ người gửi, khi còn "Mới" (admin không sửa)
    can_edit: bool = False
    # Xóa: cùng quy tắc với sửa (admin không xóa)
    can_delete: bool = False


class DevRequestCounts(BaseModel):
    """Số yêu cầu theo trạng thái (trong phạm vi người đang xem thấy, bỏ qua bộ lọc trạng thái)."""

    all: int = 0
    open: int = 0  # Mới + Đang xử lý (chưa xong)
    new: int = 0
    in_progress: int = 0
    done: int = 0
    rejected: int = 0


class DevRequestPageOut(BaseModel):
    items: list[DevRequestOut]
    total: int
    page: int
    page_size: int
    counts: DevRequestCounts
    # True = đang xem danh sách của mọi người (System Admin)
    is_admin: bool
