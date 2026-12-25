"""Bản sao lưu database (đã mã hóa) trên Google Drive: scripts/drive_backup.py ghi, trang Tình trạng hệ thống đọc."""

import re
from dataclasses import dataclass
from datetime import datetime

from app.common import google_drive

FOLDER_NAME = "HKmediOne_Backup"
FOLDER_TYPE = "application/vnd.google-apps.folder"
NAME_PATTERN = re.compile(r"hkmedi_(dev|product)_(\d{8}_\d{6})\.sql\.gz\.enc")


@dataclass(frozen=True)
class Backup:
    id: str
    name: str
    taken_at: datetime  # giờ Việt Nam, không múi giờ (lấy từ tên file)
    size: int


def find_folder() -> str | None:
    found = google_drive.list_files(
        f"name = '{FOLDER_NAME}' and mimeType = '{FOLDER_TYPE}' and trashed = false and 'me' in owners",
        "id,createdTime",
    )
    return min(found, key=lambda f: f["createdTime"])["id"] if found else None


def list_backups(folder_id: str, env: str) -> list[Backup]:
    """Các bản của 1 môi trường, mới nhất trước. File có tên khác mẫu bị bỏ qua."""
    backups = []
    for file in google_drive.list_files(f"'{folder_id}' in parents and trashed = false", "id,name,size"):
        match = NAME_PATTERN.fullmatch(file["name"])
        if match and match[1] == env:
            taken_at = datetime.strptime(match[2], "%Y%m%d_%H%M%S")
            backups.append(Backup(file["id"], file["name"], taken_at, int(file.get("size", 0))))
    return sorted(backups, key=lambda b: b.taken_at, reverse=True)
