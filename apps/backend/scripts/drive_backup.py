"""Đưa bản sao lưu database ĐÃ MÃ HÓA lên Google Drive - deploy/backup.sh gọi trong container backend.

  python scripts/drive_backup.py upload <tên file> < file   Upload, kiểm tra lại, rồi xóa các bản quá hạn trên Drive
  python scripts/drive_backup.py fail "<nội dung>"           Ghi lỗi sao lưu vào Nhật ký lỗi

Nằm ở thư mục Drive riêng, tách khỏi thư mục tài liệu của app. Không cần thư mục / quyền gì tạo trước.
"""

import hashlib
import io
import os
import re
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app.db.base  # noqa: F401 - nạp đủ model để ghi được nhật ký lỗi
from app.common import google_drive, system_log
from app.common.dates import VN_TIMEZONE
from app.models.system_log import LogLevel, LogSource

FOLDER_NAME = "HKmediOne_Backup"
KEEP_DAYS = 14
# Luôn giữ ít nhất chừng này bản mới nhất, dù sao lưu bị ngưng lâu ngày
KEEP_MIN = 7
NAME_PATTERN = re.compile(r"(hkmedi_(?:dev|product))_(\d{8}_\d{6})\.sql\.gz\.enc")


def log_failure(message: str, exc: BaseException | None = None) -> None:
    system_log.record(
        LogLevel.ERROR,
        message,
        source=LogSource.SYSTEM,
        feature=system_log.OTHER_FEATURE,
        exc=exc,
        hint="Xem /opt/hkmedi/backups/backup.log trên server. Bản chưa gửi được vẫn nằm trong thư mục đó.",
    )


def _list(query: str, fields: str) -> list[dict]:
    files, page_token = [], None
    while True:
        params = {"q": query, "fields": f"nextPageToken,files({fields})", "pageSize": 1000}
        if page_token:
            params["pageToken"] = page_token
        response = google_drive._request("GET", google_drive.FILES_URL, params=params)
        if response.status_code != 200:
            raise google_drive._to_error(response)
        data = response.json()
        files += data["files"]
        page_token = data.get("nextPageToken")
        if not page_token:
            return files


def _folder_id() -> str:
    folder_type = "application/vnd.google-apps.folder"
    found = _list(
        f"name = '{FOLDER_NAME}' and mimeType = '{folder_type}' and trashed = false and 'me' in owners", "id,createdTime"
    )
    if found:
        return min(found, key=lambda f: f["createdTime"])["id"]
    response = google_drive._request(
        "POST", google_drive.FILES_URL, json={"name": FOLDER_NAME, "mimeType": folder_type}, params={"fields": "id"}
    )
    if response.status_code != 200:
        raise google_drive._to_error(response)
    return response.json()["id"]


def expired(files: list[dict], prefix: str, now: datetime) -> list[dict]:
    """Bản quá hạn của đúng môi trường này. File có tên khác mẫu không bao giờ bị đụng tới."""
    backups = []
    for file in files:
        match = NAME_PATTERN.fullmatch(file["name"])
        if match and match[1] == prefix:
            backups.append((datetime.strptime(match[2], "%Y%m%d_%H%M%S"), file))
    backups.sort(key=lambda item: item[0], reverse=True)
    return [file for taken_at, file in backups[KEEP_MIN:] if taken_at < now - timedelta(days=KEEP_DAYS)]


def upload(name: str) -> None:
    match = NAME_PATTERN.fullmatch(name)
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
        for file in expired(_list(f"'{folder_id}' in parents and trashed = false", "id,name"), match[1], now):
            google_drive.delete_file(file["id"])
            print(f"Đã xóa bản quá hạn: {file['name']}")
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
