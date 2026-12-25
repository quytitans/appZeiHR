"""Sao chép file đính kèm từ link Google Drive (cột HĐ thử việc, HĐLĐ, Cam kết/bảo mật, Link hồ sơ trong file nhập)
sang thư mục Drive riêng tư của app rồi gắn vào hồ sơ. Bản gốc trên Drive của HR không bị đụng tới, bản sao không mang
theo quyền chia sẻ của bản gốc.

Chạy lại được: file đã có trong hồ sơ (cùng loại, tên, dung lượng) thì bỏ qua.
"""

import re
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.orm import Session

from app.common import google_drive, system_log
from app.core.config import settings
from app.models.personnel import EmployeeDocument
from app.modules.documents import files
from app.modules.personnel import service
from app.modules.personnel.schemas import EmployeeAttachmentLink, EmployeeImportFiles

PARALLEL_COPIES = 5
MAX_FILES = 100  # tối đa cho 1 người
MAX_DEPTH = 3  # thư mục con lồng nhau

FOLDER_TYPE = "application/vnd.google-apps.folder"
SHORTCUT_TYPE = "application/vnd.google-apps.shortcut"
_FIELDS = "id,name,mimeType,size,parents,shortcutDetails"
_EXTENSIONS = {mime: extension for extension, mime in files.MIME_TYPES.items() if extension != "jpeg"}

_ID = r"([A-Za-z0-9_-]{10,100})"
_LINK = re.compile(rf"^https?://(?:drive|docs)\.google\.com/.*?(?:/d/|/folders/|[?&]id=){_ID}")


def parse_drive_link(url: str) -> str | None:
    """Id file / thư mục trong link Google Drive, None nếu không phải link Drive."""
    match = _LINK.match(url.strip())
    return match[1] if match else None


@dataclass
class _Source:
    doc_type: str
    id: str
    name: str
    size: int


class _Collector:
    """Duyệt các link (file hoặc thư mục, cả thư mục con) thành danh sách file cần sao chép."""

    def __init__(self) -> None:
        self.sources: list[_Source] = []
        self.failed: list[str] = []  # lỗi tạm thời / chưa có quyền: thử lại được
        self.skipped: list[str] = []  # không hỗ trợ: thử lại cũng vậy
        self._seen: set[str] = set()

    def add_link(self, link: EmployeeAttachmentLink) -> None:
        try:
            item = self._get(link.drive_id)
        except google_drive.DriveFileNotFound:
            self.failed.append(f"{link.label}: không mở được link (đã xóa hoặc chưa chia sẻ cho tài khoản Drive của web)")
            return
        except google_drive.DriveError as exc:
            self.failed.append(f"{link.label}: {exc}")
            return
        self._add(item, link.doc_type, 0)

    def _get(self, drive_id: str) -> dict:
        response = google_drive._request(
            "GET", f"{google_drive.FILES_URL}/{drive_id}", params={"fields": _FIELDS, "supportsAllDrives": "true"}
        )
        if response.status_code != 200:
            raise google_drive._to_error(response)
        return response.json()

    def _children(self, folder_id: str) -> list[dict]:
        params = {
            "q": f"'{folder_id}' in parents and trashed=false",
            "fields": f"nextPageToken,files({_FIELDS})",
            "orderBy": "folder,name",
            "pageSize": 1000,
            "supportsAllDrives": "true",
            "includeItemsFromAllDrives": "true",
        }
        items: list[dict] = []
        while True:
            response = google_drive._request("GET", google_drive.FILES_URL, params=params)
            if response.status_code != 200:
                raise google_drive._to_error(response)
            data = response.json()
            items += data["files"]
            if not data.get("nextPageToken"):
                return items
            params["pageToken"] = data["nextPageToken"]

    def _add(self, item: dict, doc_type: str, depth: int) -> None:
        name = item["name"]
        try:
            if item["mimeType"] == SHORTCUT_TYPE:
                item = self._get(item["shortcutDetails"]["targetId"])
            if item["id"] in self._seen:
                return
            self._seen.add(item["id"])
            # Thư mục của app chứa tài liệu có phân quyền: không cho lấy ra bằng cách dán id vào file nhập
            folder = settings.GOOGLE_DRIVE_FOLDER_ID
            if item["id"] == folder or folder in item.get("parents", []):
                self.skipped.append(f"{name}: file thuộc thư mục riêng của web")
                return
            if item["mimeType"] == FOLDER_TYPE:
                if depth > MAX_DEPTH:
                    self.skipped.append(f"{name}: thư mục con lồng quá sâu")
                    return
                for child in self._children(item["id"]):
                    self._add(child, doc_type, depth + 1)
                return
        except google_drive.DriveError as exc:
            self.failed.append(f"{name}: {exc}")
            return

        # Đuôi file theo loại thật trên Drive nếu tên không có đuôi hợp lệ
        path = Path(name.replace("/", "-").replace("\\", "-"))
        extension = path.suffix.lower().lstrip(".")
        stem = path.stem
        if extension not in files.MIME_TYPES:
            stem, extension = path.name, _EXTENSIONS.get(item["mimeType"], "")
        size = int(item.get("size") or 0)
        if not extension or not size:
            self.skipped.append(f"{name}: loại file không hỗ trợ")
        elif size > settings.DOCUMENT_MAX_SIZE_MB * 1024 * 1024:
            self.skipped.append(f"{name}: vượt quá {settings.DOCUMENT_MAX_SIZE_MB}MB")
        elif len(self.sources) >= MAX_FILES:
            self.skipped.append(f"{name}: vượt quá {MAX_FILES} file cho 1 người")
        else:
            self.sources.append(_Source(doc_type, item["id"], f"{stem[: 254 - len(extension)]}.{extension}", size))


def _copy(source: _Source) -> str | google_drive.DriveError:
    try:
        response = google_drive._request(
            "POST",
            f"{google_drive.FILES_URL}/{source.id}/copy",
            params={"supportsAllDrives": "true", "fields": "id"},
            json={"name": source.name, "parents": [settings.GOOGLE_DRIVE_FOLDER_ID]},
        )
        if response.status_code != 200:
            raise google_drive._to_error(response)
        return response.json()["id"]
    except google_drive.DriveError as exc:
        return exc


def import_files(db: Session, employee_id: int, links: Sequence[EmployeeAttachmentLink]) -> EmployeeImportFiles:
    """Gắn file từ các link vào hồ sơ. File lỗi không chặn các file khác. Người gọi giữ service.employee_files_lock."""
    if not google_drive.is_configured():
        raise google_drive.DriveNotConfigured()
    collector = _Collector()
    for link in links:
        collector.add_link(link)

    rows = db.query(EmployeeDocument).filter(EmployeeDocument.employee_id == employee_id)
    existing = {(d.doc_type, d.file_name, d.file_size) for d in rows}
    todo = [s for s in collector.sources if (s.doc_type, s.name, s.size) not in existing]
    db.commit()  # không giữ kết nối DB trong lúc Drive sao chép

    attached = 0
    with ThreadPoolExecutor(PARALLEL_COPIES) as pool:
        for source, copied in zip(todo, pool.map(system_log.in_worker(_copy), todo)):
            if isinstance(copied, google_drive.DriveError):
                collector.failed.append(f"{source.name}: {copied}")
                continue
            try:
                service.add_document(db, employee_id, source.doc_type, source.name, copied, source.size)
                attached += 1
            except Exception:
                db.rollback()
                files.logger.exception("Không lưu được file vào hồ sơ nhân viên #%s: %s", employee_id, source.name)
                files.discard_uploaded(copied)
                collector.failed.append(f"{source.name}: không lưu được vào hồ sơ")
    return EmployeeImportFiles(
        attached=attached,
        existing=len(collector.sources) - len(todo),
        failed=collector.failed,
        skipped=collector.skipped,
    )
