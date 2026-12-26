"""Yêu cầu / đề xuất phát triển gửi tới quản trị viên phát triển (chức năng chính "dev-requests")."""

import enum

from sqlalchemy import Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base, TimestampMixin


class DevRequestKind(str, enum.Enum):
    BUG = "bug"  # lỗi
    IMPROVEMENT = "improvement"  # cải tiến cái đang có
    FEATURE = "feature"  # tính năng mong muốn có thêm


class DevRequestPriority(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class DevRequestStatus(str, enum.Enum):
    NEW = "new"
    IN_PROGRESS = "in_progress"
    DONE = "done"
    REJECTED = "rejected"


class DevRequest(TimestampMixin, Base):
    __tablename__ = "dev_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    # NULL = đề xuất gửi trước khi có phân loại
    kind: Mapped[DevRequestKind | None] = mapped_column(Enum(DevRequestKind), nullable=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[DevRequestPriority] = mapped_column(
        Enum(DevRequestPriority),
        default=DevRequestPriority.MEDIUM,
        server_default=DevRequestPriority.MEDIUM.name,
        nullable=False,
    )
    # Chỉ System Admin đổi trạng thái; người gửi chỉ sửa / xóa được khi còn "Mới"
    status: Mapped[DevRequestStatus] = mapped_column(
        Enum(DevRequestStatus),
        default=DevRequestStatus.NEW,
        server_default=DevRequestStatus.NEW.name,
        nullable=False,
        index=True,
    )
    # Bắt buộc khi trạng thái là "Từ chối"; đổi sang trạng thái khác thì xóa
    reject_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Tài khoản bị xóa thì giữ lại yêu cầu, chỉ mất thông tin người gửi
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    images: Mapped[list["DevRequestImage"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, lazy="selectin", order_by="DevRequestImage.id"
    )
    created_by: Mapped["User | None"] = relationship("User", foreign_keys=[created_by_id])  # noqa: F821


class DevRequestImage(Base):
    """Ảnh minh họa của đề xuất, file nằm trên Google Drive. Đề xuất chuyển sang "Đã xử lý" thì ảnh bị
    xóa vĩnh viễn (cả file trên Drive lẫn bản ghi)."""

    __tablename__ = "dev_request_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    dev_request_id: Mapped[int] = mapped_column(
        ForeignKey("dev_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    drive_file_id: Mapped[str] = mapped_column(String(100), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
