"""Tài liệu văn bản ban hành nội bộ (quy chế, quy định, quyết định, thông báo...)."""

import enum
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, Column, DateTime, Enum, ForeignKey, Integer, String, Table, Text, exists, func, or_
from sqlalchemy.ext.associationproxy import AssociationProxy, association_proxy
from sqlalchemy.orm import Mapped, declared_attr, mapped_column, relationship

from app.db.base_class import Base, TimestampMixin
from app.models.personnel import PositionLevel

# Phân quyền xem nhóm nghiệp vụ: phòng ban / chức danh / Zei Level / tài khoản được phép xem.
# Cả 4 bảng đều trống cho 1 nhóm = mặc định, ai cũng xem được.
document_group_positions = Table(
    "document_group_positions",
    Base.metadata,
    Column("group_id", ForeignKey("document_groups.id", ondelete="CASCADE"), primary_key=True),
    Column("position_id", ForeignKey("positions.id", ondelete="CASCADE"), primary_key=True),
)

document_group_users = Table(
    "document_group_users",
    Base.metadata,
    Column("group_id", ForeignKey("document_groups.id", ondelete="CASCADE"), primary_key=True),
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
)

document_group_departments = Table(
    "document_group_departments",
    Base.metadata,
    Column("group_id", ForeignKey("document_groups.id", ondelete="CASCADE"), primary_key=True),
    Column("department_id", ForeignKey("departments.id", ondelete="CASCADE"), primary_key=True),
)


class DocumentGroupLevel(Base):
    """Zei Level được xem nhóm - đọc/ghi qua DocumentGroup.allowed_levels."""

    __tablename__ = "document_group_levels"

    group_id: Mapped[int] = mapped_column(ForeignKey("document_groups.id", ondelete="CASCADE"), primary_key=True)
    level: Mapped[PositionLevel] = mapped_column(Enum(PositionLevel), primary_key=True)


# Phân quyền xem TỪNG tài liệu bên trong nhóm. Cả 4 bảng trống = theo nhóm (ai xem được nhóm thì xem
# được tài liệu). Có chọn = phải xem được nhóm VÀ thuộc danh sách này - chỉ thu hẹp, không mở rộng ra
# ngoài nhóm (xem can_view_document_rule ở app/modules/documents/router.py).
issued_document_positions = Table(
    "issued_document_positions",
    Base.metadata,
    Column("document_id", ForeignKey("issued_documents.id", ondelete="CASCADE"), primary_key=True),
    Column("position_id", ForeignKey("positions.id", ondelete="CASCADE"), primary_key=True),
)

issued_document_users = Table(
    "issued_document_users",
    Base.metadata,
    Column("document_id", ForeignKey("issued_documents.id", ondelete="CASCADE"), primary_key=True),
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
)

issued_document_departments = Table(
    "issued_document_departments",
    Base.metadata,
    Column("document_id", ForeignKey("issued_documents.id", ondelete="CASCADE"), primary_key=True),
    Column("department_id", ForeignKey("departments.id", ondelete="CASCADE"), primary_key=True),
)


class IssuedDocumentLevel(Base):
    """Zei Level được xem tài liệu - đọc/ghi qua IssuedDocument.allowed_levels."""

    __tablename__ = "issued_document_levels"

    document_id: Mapped[int] = mapped_column(ForeignKey("issued_documents.id", ondelete="CASCADE"), primary_key=True)
    level: Mapped[PositionLevel] = mapped_column(Enum(PositionLevel), primary_key=True)


class DocumentStatus(str, enum.Enum):
    """Trạng thái phê duyệt tài liệu."""

    NEW = "new"
    APPROVED = "approved"


class ArchivableMixin:
    """Xóa mềm: có deleted_at = đang nằm trong Lưu trữ (thùng rác).

    Mọi quan hệ (nhóm, phân quyền...) giữ nguyên khi xóa để khôi phục được về đúng vị trí ban đầu.
    Tài liệu trong nhóm bị xóa KHÔNG bị đánh dấu riêng - nó bị ẩn theo nhóm.
    """

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)

    @declared_attr
    def deleted_by_id(cls) -> Mapped[int | None]:
        return mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    @declared_attr
    def deleted_by(cls) -> Mapped["User | None"]:  # noqa: F821
        return relationship("User", foreign_keys=[cls.deleted_by_id])


class DocumentGroup(ArchivableMixin, TimestampMixin, Base):
    """Nhóm nghiệp vụ (Chung, Đào tạo, Kế toán...) - cấp trên cùng khi duyệt tài liệu."""

    __tablename__ = "document_groups"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Màu thẻ, chọn trong 10 màu có sẵn (GroupColor ở documents/schemas.py)
    color: Mapped[str] = mapped_column(String(20), default="brand", server_default="brand", nullable=False)
    # Thứ tự hiển thị trên màn chọn nhóm (nhỏ đứng trước)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    # Chặn hoàn toàn với mọi vai trò trừ ACCESS_ADMIN_ROLES, bất kể allowed_positions/users/departments/levels
    # (xem user_can_view ở app/common/access.py) - nút "Chặn tất cả" riêng trong popup Phân quyền.
    is_blocked: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)


    # Đã xóa vĩnh viễn nhưng còn tài liệu bị xóa riêng lẻ trong Lưu trữ trỏ về: giữ dòng này (ẩn khỏi
    # mọi danh sách) để biết vị trí gốc + phân quyền khi khôi phục; tự mất khi hết tài liệu trỏ về.
    purged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    documents: Mapped[list["IssuedDocument"]] = relationship("IssuedDocument", back_populates="group")
    categories: Mapped[list["DocumentCategory"]] = relationship(
        "DocumentCategory", back_populates="group", cascade="all, delete-orphan", passive_deletes=True
    )
    allowed_positions: Mapped[list["Position"]] = relationship(  # noqa: F821
        "Position", secondary=document_group_positions, lazy="selectin"
    )
    allowed_users: Mapped[list["User"]] = relationship(  # noqa: F821
        "User", secondary=document_group_users, lazy="selectin"
    )
    allowed_departments: Mapped[list["Department"]] = relationship(  # noqa: F821
        "Department", secondary=document_group_departments, lazy="selectin"
    )
    level_links: Mapped[list["DocumentGroupLevel"]] = relationship(
        "DocumentGroupLevel", cascade="all, delete-orphan", passive_deletes=True, lazy="selectin"
    )
    allowed_levels: AssociationProxy[list[PositionLevel]] = association_proxy(
        "level_links", "level", creator=lambda level: DocumentGroupLevel(level=level)
    )

    @property
    def is_restricted(self) -> bool:
        return bool(self.allowed_positions or self.allowed_users or self.allowed_departments or self.level_links)


DEFAULT_CATEGORY_NAME = "Khác"


class DocumentCategory(TimestampMixin, Base):
    """Danh mục (Quy chế, Quyết định...) - riêng cho từng nhóm nghiệp vụ, admin tự thêm/sửa/xóa.

    Mỗi nhóm luôn có đúng 1 danh mục mặc định "Khác" (is_default): không sửa/xóa được, là nơi nhận
    tài liệu của danh mục bị xóa. Tài liệu luôn thuộc 1 danh mục của chính nhóm chứa nó.
    """

    __tablename__ = "document_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    # nullable ở DB chỉ để migration giữ được danh mục cũ của tài liệu chưa gán nhóm (nếu có)
    group_id: Mapped[int | None] = mapped_column(
        ForeignKey("document_groups.id", ondelete="CASCADE"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)

    group: Mapped["DocumentGroup | None"] = relationship("DocumentGroup", back_populates="categories")
    documents: Mapped[list["IssuedDocument"]] = relationship("IssuedDocument", back_populates="category")


class IssuedDocument(ArchivableMixin, TimestampMixin, Base):
    __tablename__ = "issued_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("document_categories.id"), nullable=False)
    # nullable ở DB chỉ để migration chạy được trên bảng đã có dữ liệu; tài liệu mới luôn phải có nhóm
    group_id: Mapped[int | None] = mapped_column(ForeignKey("document_groups.id"), nullable=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    # Link xem trên Google Drive; tài liệu mẫu cũ (drive_file_id trống) là đường dẫn /files/... trên đĩa
    file_url: Mapped[str] = mapped_column(String(500), nullable=False)
    drive_file_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Dung lượng file (byte); tài liệu cũ chưa có thì chạy scripts/backfill_document_sizes.py
    file_size: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    # Bản PDF xem trước của file Word/Excel/PowerPoint, nằm cùng thư mục Drive với file gốc. Tạo ở lần
    # xem đầu tiên; bị xóa cùng file gốc khi thay file hoặc xóa vĩnh viễn (xem files.delete_stored).
    preview_drive_file_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Mã do trình duyệt sinh cho mỗi file, để gửi lại khi rớt mạng không tạo tài liệu trùng
    upload_key: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    status: Mapped[DocumentStatus] = mapped_column(
        Enum(DocumentStatus), default=DocumentStatus.NEW, server_default=DocumentStatus.NEW.name, nullable=False
    )

    # Người upload: cùng System Admin là người được đổi phân quyền xem / khóa tài liệu này.
    # Tài liệu upload trước khi có cột này để trống -> chỉ admin quản lý.
    uploaded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # Khóa tạm thời: vẫn hiện tên trong danh sách nhưng không xem trước / tải / chia sẻ được
    # (trừ admin và người upload). Mở khóa = xóa 3 cột này.
    locked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    locked_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    lock_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    category: Mapped["DocumentCategory"] = relationship("DocumentCategory", back_populates="documents")
    group: Mapped["DocumentGroup | None"] = relationship("DocumentGroup", back_populates="documents")
    uploaded_by: Mapped["User | None"] = relationship("User", foreign_keys=[uploaded_by_id])  # noqa: F821
    locked_by: Mapped["User | None"] = relationship("User", foreign_keys=[locked_by_id])  # noqa: F821
    allowed_positions: Mapped[list["Position"]] = relationship(  # noqa: F821
        "Position", secondary=issued_document_positions, lazy="selectin"
    )
    allowed_users: Mapped[list["User"]] = relationship(  # noqa: F821
        "User", secondary=issued_document_users, lazy="selectin"
    )
    allowed_departments: Mapped[list["Department"]] = relationship(  # noqa: F821
        "Department", secondary=issued_document_departments, lazy="selectin"
    )
    level_links: Mapped[list["IssuedDocumentLevel"]] = relationship(
        "IssuedDocumentLevel", cascade="all, delete-orphan", passive_deletes=True, lazy="selectin"
    )
    allowed_levels: AssociationProxy[list[PositionLevel]] = association_proxy(
        "level_links", "level", creator=lambda level: IssuedDocumentLevel(level=level)
    )

    @property
    def is_restricted(self) -> bool:
        return bool(self.allowed_positions or self.allowed_users or self.allowed_departments or self.level_links)

    @property
    def is_locked(self) -> bool:
        return self.locked_at is not None


def document_restricted_clause():
    """Bản SQL của IssuedDocument.is_restricted: tài liệu có danh sách xem riêng."""
    return or_(
        *(
            exists().where(table.c.document_id == IssuedDocument.id)
            for table in (
                issued_document_positions,
                issued_document_users,
                issued_document_departments,
                IssuedDocumentLevel.__table__,
            )
        )
    )


# Tài liệu người dùng ghim (yêu thích) và lần xem gần nhất của từng người - mỗi cặp (người, tài liệu)
# chỉ 1 dòng. Xóa vĩnh viễn tài liệu / tài khoản thì DB tự xóa theo (ON DELETE CASCADE).
document_favorites = Table(
    "document_favorites",
    Base.metadata,
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("document_id", ForeignKey("issued_documents.id", ondelete="CASCADE"), primary_key=True),
    Column("created_at", DateTime, server_default=func.now(), nullable=False),
)

document_views = Table(
    "document_views",
    Base.metadata,
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("document_id", ForeignKey("issued_documents.id", ondelete="CASCADE"), primary_key=True),
    Column("viewed_at", DateTime, server_default=func.now(), nullable=False, index=True),
)
