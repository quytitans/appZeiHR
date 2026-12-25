"""Nhật ký lỗi hệ thống (trang Quản trị › Nhật ký lỗi, chỉ System Admin). Ghi qua app/common/system_log.py."""

import enum
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base


class LogLevel(str, enum.Enum):
    ERROR = "error"  # hệ thống hỏng: lỗi code, DB, Google Drive...
    WARNING = "warning"  # thao tác bị từ chối: dữ liệu sai, không đủ quyền, file nhập có dòng lỗi...


class LogSource(str, enum.Enum):
    API = "api"
    IMPORT = "import"  # nhập nhân sự từ Excel
    CLIENT = "client"  # lỗi giao diện trong trình duyệt
    SYSTEM = "system"  # logger của backend (Drive, dọn dữ liệu...)


class SystemLog(Base):
    __tablename__ = "system_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Mã lỗi hiện cho người dùng khi hệ thống hỏng, để admin tra lại đúng dòng này
    code: Mapped[str] = mapped_column(String(16), unique=True, nullable=False)
    # Giờ UTC (không múi giờ). Lỗi giống hệt lặp lại trong thời gian ngắn thì gộp: tăng occurrences + last_seen_at
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    occurrences: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, index=True)

    level: Mapped[LogLevel] = mapped_column(Enum(LogLevel), nullable=False)
    source: Mapped[LogSource] = mapped_column(Enum(LogSource), nullable=False)
    feature: Mapped[str] = mapped_column(String(100), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    hint: Mapped[str | None] = mapped_column(Text, nullable=True)

    method: Mapped[str | None] = mapped_column(String(10), nullable=True)
    path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    page: Mapped[str | None] = mapped_column(String(500), nullable=True)  # trang người dùng đang mở
    error_type: Mapped[str | None] = mapped_column(String(200), nullable=True)
    location: Mapped[str | None] = mapped_column(String(300), nullable=True)  # file:dòng trong code
    traceback: Mapped[str | None] = mapped_column(Text, nullable=True)
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Cố ý KHÔNG khóa ngoại: giữ tên người thao tác khi tài khoản bị xóa, và việc ghi log (kết nối DB riêng)
    # không phải chờ khóa dòng users của request đang chạy
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    username: Mapped[str | None] = mapped_column(String(255), nullable=True)
    user_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
