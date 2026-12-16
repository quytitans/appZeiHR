"""Tài liệu văn bản ban hành nội bộ (quy chế, quy định, quyết định, thông báo...)."""

import enum

from sqlalchemy import Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base, TimestampMixin


class DocumentStatus(str, enum.Enum):
    """Trạng thái phê duyệt tài liệu."""

    NEW = "new"
    APPROVED = "approved"


class DocumentGroup(TimestampMixin, Base):
    """Nhóm nghiệp vụ (Chung, Đào tạo, Kế toán...) - cấp trên cùng khi duyệt tài liệu."""

    __tablename__ = "document_groups"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Thứ tự hiển thị trên màn chọn nhóm (nhỏ đứng trước)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)

    documents: Mapped[list["IssuedDocument"]] = relationship("IssuedDocument", back_populates="group")


class DocumentCategory(TimestampMixin, Base):
    __tablename__ = "document_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)

    documents: Mapped[list["IssuedDocument"]] = relationship("IssuedDocument", back_populates="category")


class IssuedDocument(TimestampMixin, Base):
    __tablename__ = "issued_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("document_categories.id"), nullable=False)
    # nullable ở DB chỉ để migration chạy được trên bảng đã có dữ liệu; tài liệu mới luôn phải có nhóm
    group_id: Mapped[int | None] = mapped_column(ForeignKey("document_groups.id"), nullable=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_url: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[DocumentStatus] = mapped_column(
        Enum(DocumentStatus), default=DocumentStatus.NEW, server_default=DocumentStatus.NEW.name, nullable=False
    )

    category: Mapped["DocumentCategory"] = relationship("DocumentCategory", back_populates="documents")
    group: Mapped["DocumentGroup | None"] = relationship("DocumentGroup", back_populates="documents")
