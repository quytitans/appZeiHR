"""Đưa bản sao lưu database ĐÃ MÃ HÓA lên Google Drive - deploy/backup.sh gọi trong container backend.

  python scripts/drive_backup.py upload <tên file> < file   Upload, kiểm tra lại, rồi xóa các bản quá hạn trên Drive
  python scripts/drive_backup.py fail "<nội dung>"           Ghi lỗi sao lưu vào Nhật ký lỗi

Nằm ở thư mục Drive riêng, tách khỏi thư mục tài liệu của app. Không cần thư mục / quyền gì tạo trước.
"""

import hashlib
import io
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app.db.base  # noqa: F401 - nạp đủ model để ghi được nhật ký lỗi
from app.common import backups, google_drive, system_log
from app.common.dates import VN_TIMEZONE
from app.models.system_log import LogLevel, LogSource

KEEP_DAYS = 14
# Luôn giữ ít nhất chừng này bản mới nhất, dù sao lưu bị ngưng lâu ngày
KEEP_MIN = 7


def log_failure(message: str, exc: BaseException | None = None) -> None:
    system_log.record(
        LogLevel.ERROR,
        message,
        source=LogSource.SYSTEM,
        feature=system_log.OTHER_FEATURE,
        exc=exc,
        hint="Xem /opt/hkmedi/backups/backup.log trên server. Bản chưa gửi được vẫn nằm trong thư mục đó.",
    )


def _folder_id() -> str:
    if folder_id := backups.find_folder():
        return folder_id
    response = google_drive._request(
        "POST",
        google_drive.FILES_URL,
        json={"name": backups.FOLDER_NAME, "mimeType": backups.FOLDER_TYPE},
        params={"fields": "id"},
    )
    if response.status_code != 200:
        raise google_drive._to_error(response)
    return response.json()["id"]


def expired(items: list[backups.Backup], now: datetime) -> list[backups.Backup]:
    """items: các bản của 1 môi trường, mới nhất trước."""
    return [b for b in items[KEEP_MIN:] if b.taken_at < now - timedelta(days=KEEP_DAYS)]


def upload(name: str) -> None:
    match = backups.NAME_PATTERN.fullmatch(name)
    content = sys.stdin.buffer.read()
    if not match or not content:
        raise ValueError(f"Bản sao lưu rỗng hoặc sai tên: {name}")
    folder_id = _folder_id()
    stored = google_drive.upload_file(
        io.BytesIO(content), len(content), name, "application/octet-stream", folder_id=folder_id
    )
    response = google_drive._request("GET", f"{google_drive.FILES_URL}/{stored.id}", params={"fields": "md5Checksum"})
    if response.status_code != 200:
        raise google_drive._to_error(response)
    if response.json().get("md5Checksum") != hashlib.md5(content).hexdigest():
        raise google_drive.DriveError("Bản sao lưu trên Drive không khớp bản gốc")

    # Bản mới đã an toàn trên Drive: lỗi dọn bản cũ chỉ ghi nhật ký, không coi là sao lưu hỏng
    try:
        now = datetime.now(VN_TIMEZONE).replace(tzinfo=None)
        for old in expired(backups.list_backups(folder_id, match[1]), now):
            google_drive.delete_file(old.id)
            print(f"Đã xóa bản quá hạn: {old.name}")
    except google_drive.DriveError as exc:
        log_failure("Không dọn được các bản sao lưu quá hạn trên Google Drive", exc)


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("upload", "fail"):
        sys.exit(__doc__)
    if sys.argv[1] == "fail":
        log_failure(sys.argv[2])
    else:
        try:
            upload(sys.argv[2])
        except Exception as exc:
            log_failure(f"Không đưa được bản sao lưu {sys.argv[2]} lên Google Drive", exc)
            sys.exit(f"LỖI: {exc}")
