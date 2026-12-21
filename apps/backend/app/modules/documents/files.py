"""File đính kèm của Tài liệu văn bản ban hành: kiểm tra, upload, tải về, xóa.

Tài liệu mới nằm trên Google Drive (có drive_file_id). Tài liệu mẫu cũ nằm trên đĩa cục bộ
(file_url dạng /files/...), vẫn tải và xóa được.
"""

import logging
import threading
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

from fastapi import HTTPException, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse

from app.common import google_drive
from app.common.storage import delete_stored_file
from app.core.config import settings

logger = logging.getLogger(__name__)

MIME_TYPES = {
    "pdf": "application/pdf",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
}

# Tổng số file toàn server đẩy lên Drive cùng lúc (mọi người dùng cộng lại). Mỗi upload chiếm 1 thread
# trong pool ~40 của FastAPI nên phải chừa chỗ cho các API khác.
MAX_PARALLEL_UPLOADS = 12
UPLOAD_WAIT_SECONDS = 5
_upload_slots = threading.BoundedSemaphore(MAX_PARALLEL_UPLOADS)

DELETE_BATCH_SIZE = 20
DELETE_PARALLEL = 5


def http_error(exc: google_drive.DriveError, detail: str | None = None) -> HTTPException:
    code = (
        status.HTTP_503_SERVICE_UNAVAILABLE
        if isinstance(exc, google_drive.DriveNotConfigured)
        else status.HTTP_502_BAD_GATEWAY
    )
    return HTTPException(status_code=code, detail=detail or str(exc))


def validate_upload(file: UploadFile) -> tuple[str, str]:
    """Trả về (tên file, mime type). Mime lấy theo đuôi file, không tin giá trị trình duyệt gửi."""
    path = Path((file.filename or "").replace("\\", "/").split("/")[-1])
    extension = path.suffix.lower().lstrip(".")
    if extension not in MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Chỉ chấp nhận file: {', '.join(sorted(MIME_TYPES))}",
        )
    if not file.size:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File rỗng")
    if file.size > settings.DOCUMENT_MAX_SIZE_MB * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File vượt quá dung lượng tối đa {settings.DOCUMENT_MAX_SIZE_MB}MB",
        )
    # Giữ đuôi file khi tên quá dài (cột file_name 255 ký tự)
    return path.stem[: 254 - len(extension)] + "." + extension, MIME_TYPES[extension]


def upload_to_drive(file: UploadFile, name: str, mime_type: str) -> google_drive.DriveFile:
    if not _upload_slots.acquire(timeout=UPLOAD_WAIT_SECONDS):
        # Trình duyệt tự chờ rồi gửi lại khi nhận 429
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Hệ thống đang xử lý nhiều tài liệu. Vui lòng thử lại sau ít phút.",
        )
    try:
        return google_drive.upload_file(file.file, file.size, name, mime_type)
    except google_drive.DriveError as exc:
        raise http_error(exc) from exc
    finally:
        _upload_slots.release()


def discard_uploaded(drive_file_id: str) -> None:
    try:
        google_drive.delete_file(drive_file_id)
    except google_drive.DriveError:
        logger.exception("File mồ côi trên Drive, cần xóa tay: %s", drive_file_id)


def delete_stored(drive_file_id: str | None, file_url: str) -> None:
    """Xóa file thật (Drive hoặc đĩa). Raise DriveError nếu Drive không xóa được."""
    if drive_file_id:
        google_drive.delete_file(drive_file_id)
    elif file_url.startswith("/files/"):
        delete_stored_file(file_url)


def delete_many(rows: Sequence) -> tuple[list[int], google_drive.DriveError | None]:
    """Xóa song song file của các dòng (id, drive_file_id, file_url).

    Trả về id đã xóa xong và lỗi đầu tiên (nếu có)."""

    def _delete(row) -> google_drive.DriveError | None:
        try:
            delete_stored(row.drive_file_id, row.file_url)
        except google_drive.DriveError as exc:
            return exc
        return None

    with ThreadPoolExecutor(DELETE_PARALLEL) as pool:
        errors = list(pool.map(_delete, rows))
    done = [row.id for row, error in zip(rows, errors) if error is None]
    return done, next((error for error in errors if error is not None), None)


def download_response(drive_file_id: str | None, file_url: str, file_name: str):
    media_type = MIME_TYPES.get(Path(file_name).suffix.lower().lstrip("."), "application/octet-stream")
    headers = {"X-Content-Type-Options": "nosniff"}
    if drive_file_id:
        try:
            response = google_drive.open_download(drive_file_id)
        except google_drive.DriveError as exc:
            raise http_error(exc) from exc
        headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(file_name)}"
        return StreamingResponse(google_drive.iter_download(response), media_type=media_type, headers=headers)

    path = Path(settings.UPLOAD_DIR) / file_url.removeprefix("/files/")
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File không còn trên máy chủ")
    return FileResponse(path, media_type=media_type, filename=file_name, headers=headers)
