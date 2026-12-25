"""Đo tình trạng máy chủ và Google Drive. Mọi ngưỡng tốt / kém nằm ở đầu file này.

Backend chạy trong container nhưng ổ đĩa, RAM, CPU, uptime đọc được đều là của CẢ máy chủ (dev và production
dùng chung 1 VPS nên 2 trang ra số gần như nhau)."""

import logging
import os
import shutil
import time
from datetime import datetime, timedelta

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.common import backups, google_drive
from app.common.dates import VN_TIMEZONE
from app.core.config import settings
from app.modules.system_status.schemas import (
    BackupCheck,
    BackupItem,
    Check,
    CpuCheck,
    DatabaseCheck,
    DriveStatusOut,
    DriveStorageCheck,
    LatencyCheck,
    Level,
    ServerStatusOut,
    UsageCheck,
)

logger = logging.getLogger(__name__)

# (từ mức này là "cần chú ý", từ mức này là "kém")
DISK_PERCENT = (80, 90)
MEMORY_PERCENT = (85, 95)
CPU_PERCENT = (80, 95)
DATABASE_MS = (100, 500)
DRIVE_MS = (2000, 5000)
DRIVE_PERCENT = (80, 95)
BACKUP_HOURS = (26, 50)  # sao lưu 2h sáng mỗi ngày: lỡ 1 lần / lỡ 2 lần
TOKEN_DAYS = (7, 2)


def rate(value: float, limits: tuple[float, float]) -> Level:
    return "bad" if value >= limits[1] else "warning" if value >= limits[0] else "good"


def _usage(total: int, free: int, limits: tuple[float, float], note: str) -> UsageCheck:
    used = total - free
    percent = round(used / total * 100, 1)
    level = rate(percent, limits)
    return UsageCheck(
        level=level, note=None if level == "good" else note, total=total, used=used, free=free, percent=percent, limits=limits
    )


def _disk() -> UsageCheck:
    disk = shutil.disk_usage("/")
    # free = phần app dùng được; hệ điều hành giữ riêng một ít nên used + free < total
    return _usage(
        disk.used + disk.free,
        disk.free,
        DISK_PERCENT,
        "Sắp đầy. Đầy ổ thì database ngừng ghi được: dọn bớt hoặc nâng gói hosting.",
    )


def _memory() -> UsageCheck:
    info = {}
    with open("/proc/meminfo", encoding="ascii") as file:
        for line in file:
            key, value = line.split(":")
            info[key] = int(value.split()[0]) * 1024
    return _usage(
        info["MemTotal"], info["MemAvailable"], MEMORY_PERCENT, "Bộ nhớ gần hết: web có thể chậm. Kéo dài thì nâng RAM."
    )


def _cpu_times() -> tuple[int, int]:
    with open("/proc/stat", encoding="ascii") as file:
        # user nice system idle iowait irq softirq steal
        values = [int(v) for v in file.readline().split()[1:9]]
    return sum(values), values[3] + values[4]


def _cpu() -> CpuCheck:
    total_before, idle_before = _cpu_times()
    time.sleep(0.4)
    total_after, idle_after = _cpu_times()
    total = max(1, total_after - total_before)
    percent = round(min(100, max(0, (1 - (idle_after - idle_before) / total) * 100)), 1)
    level = rate(percent, CPU_PERCENT)
    return CpuCheck(
        level=level,
        note=None if level == "good" else "Đang tải cao. Chỉ đáng lo nếu kéo dài nhiều phút.",
        percent=percent,
        limits=CPU_PERCENT,
        cores=os.cpu_count() or 1,
    )


def _database(db: Session) -> DatabaseCheck:
    db.execute(text("SELECT 1"))  # bỏ qua thời gian mở kết nối
    started = time.perf_counter()
    db.execute(text("SELECT 1"))
    ms = round((time.perf_counter() - started) * 1000, 1)
    size = db.execute(
        text(
            "SELECT COALESCE(SUM(data_length + index_length), 0) FROM information_schema.tables"
            " WHERE table_schema = DATABASE()"
        )
    ).scalar()
    level = rate(ms, DATABASE_MS)
    return DatabaseCheck(
        level=level,
        note=None if level == "good" else "Phản hồi chậm hơn bình thường.",
        ms=ms,
        limits=DATABASE_MS,
        size=int(size),
    )


def server_status(db: Session) -> ServerStatusOut:
    with open("/proc/uptime", encoding="ascii") as file:
        uptime = int(float(file.read().split()[0]))
    return ServerStatusOut(
        env=settings.APP_ENV,
        uptime_seconds=uptime,
        disk=_disk(),
        memory=_memory(),
        cpu=_cpu(),
        database=_database(db),
    )


def drive_storage(quota: dict) -> DriveStorageCheck:
    used, trash = int(quota.get("usage", 0)), int(quota.get("usageInDriveTrash", 0))
    if not quota.get("limit"):
        return DriveStorageCheck(level="good", total=None, used=used, free=None, percent=None, trash=trash)
    total = int(quota["limit"])
    percent = round(used / total * 100, 1) if total else 100.0
    level = rate(percent, DRIVE_PERCENT)
    note = "Sắp đầy. Đầy thì không tải thêm file và không sao lưu được: dọn bớt hoặc mua thêm dung lượng."
    return DriveStorageCheck(
        level=level,
        note=None if level == "good" else note,
        total=total,
        used=used,
        free=max(0, total - used),
        percent=percent,
        trash=trash,
    )


def backup_check(items: list[backups.Backup], now: datetime) -> BackupCheck:
    if not items:
        return BackupCheck(level="bad", note="Chưa có bản sao lưu nào trên Google Drive.", items=[])
    level = rate((now - items[0].taken_at).total_seconds() / 3600, BACKUP_HOURS)
    return BackupCheck(
        level=level,
        note=None if level == "good" else "Đã lỡ lịch sao lưu 2 giờ sáng. Xem Nhật ký lỗi và backup.log trên máy chủ.",
        items=[BackupItem(taken_at=b.taken_at, size=b.size) for b in items],
    )


def _backup() -> BackupCheck | None:
    if settings.APP_ENV not in ("dev", "product"):
        return None
    folder_id = backups.find_folder()
    items = backups.list_backups(folder_id, settings.APP_ENV) if folder_id else []
    return backup_check(items, datetime.now(VN_TIMEZONE).replace(tzinfo=None))


def _connection(ms: float, expires_at: datetime | None) -> Check:
    if expires_at is not None:
        days = (expires_at - datetime.now(VN_TIMEZONE).replace(tzinfo=None)) / timedelta(days=1)
        if days <= TOKEN_DAYS[0]:
            return Check(
                level="bad" if days <= TOKEN_DAYS[1] else "warning",
                note=f"Mã kết nối hết hạn lúc {expires_at:%H:%M %d/%m/%Y}. Cần lấy mã mới trước lúc đó.",
            )
    level = rate(ms, DRIVE_MS)
    return Check(
        level=level, note=None if level == "good" else "Đang phản hồi chậm, tải file sẽ lâu hơn bình thường."
    )


def drive_status() -> DriveStatusOut:
    """Drive lỗi không phải lỗi của trang này: trả 200 kèm lý do để admin đọc được ngay."""
    try:
        google_drive.warm_up()  # lấy token trước để không tính vào thời gian phản hồi
        started = time.perf_counter()
        about = google_drive.get_about()
        ms = round((time.perf_counter() - started) * 1000)
        expires_at = google_drive.token_expires_at()
        return DriveStatusOut(
            connection=_connection(ms, expires_at),
            latency=LatencyCheck(level=rate(ms, DRIVE_MS), ms=ms, limits=DRIVE_MS),
            account=about["user"].get("emailAddress"),
            token_expires_at=expires_at,
            storage=drive_storage(about["storageQuota"]),
            backup=_backup(),
        )
    except google_drive.DriveError as exc:
        logger.warning("Không kiểm tra được Google Drive: %s", exc)
        return DriveStatusOut(connection=Check(level="bad", note=str(exc)))
