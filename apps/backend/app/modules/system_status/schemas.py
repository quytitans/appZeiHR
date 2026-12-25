from datetime import datetime
from typing import Literal

from pydantic import BaseModel

Level = Literal["good", "warning", "bad"]
# (từ mức này là "cần chú ý", từ mức này là "kém") - trang dùng để vẽ vạch ngưỡng trên biểu đồ
Limits = tuple[float, float]


class Check(BaseModel):
    """1 mục được đánh giá. note: câu giải thích + việc nên làm, chỉ có khi không tốt."""

    level: Level
    note: str | None = None


class UsageCheck(Check):
    total: int  # byte
    used: int
    free: int
    percent: float
    limits: Limits


class LatencyCheck(Check):
    ms: float
    limits: Limits


class CpuCheck(Check):
    percent: float
    limits: Limits
    cores: int


class DatabaseCheck(LatencyCheck):
    size: int  # byte


class ServerStatusOut(BaseModel):
    env: str
    uptime_seconds: int
    disk: UsageCheck
    memory: UsageCheck
    cpu: CpuCheck
    database: DatabaseCheck


class DriveStorageCheck(Check):
    """Dung lượng của cả tài khoản Google. total / free / percent = None: tài khoản không giới hạn."""

    total: int | None
    used: int
    free: int | None
    percent: float | None
    trash: int


class BackupItem(BaseModel):
    taken_at: datetime  # giờ Việt Nam
    size: int


class BackupCheck(Check):
    items: list[BackupItem]  # mới nhất trước


class DriveStatusOut(BaseModel):
    # Gồm cả hạn của mã kết nối; latency chỉ là tốc độ phản hồi
    connection: Check
    latency: LatencyCheck | None = None
    account: str | None = None
    # None = mã kết nối không giới hạn thời gian (giờ Việt Nam)
    token_expires_at: datetime | None = None
    storage: DriveStorageCheck | None = None
    # None = môi trường không có sao lưu tự động (máy dev)
    backup: BackupCheck | None = None
