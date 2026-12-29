"""File đính kèm (Tài liệu văn bản ban hành, tài liệu hồ sơ nhân sự): kiểm tra, upload, tải về, xóa.

Mọi file chỉ nằm trên Google Drive (drive_file_id) - KHÔNG lưu file trên ổ đĩa server (ngoại lệ duy nhất:
ảnh đại diện, xem app/common/images.py). Bản ghi cũ từng lưu file trên đĩa (file_url /files/..., không
có drive_file_id) được coi là mất file: tải/xem trả 404, xóa chỉ xóa bản ghi.
"""

import io
import logging
import threading
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import update
from sqlalchemy.orm import Session
from fastapi.responses import StreamingResponse

from app.common import google_drive, system_log
from app.common.view_as import commit_system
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


def delete_stored(drive_file_id: str | None, preview_drive_file_id: str | None = None) -> None:
    """Xóa file trên Drive cùng bản PDF xem trước (nếu có). Bản ghi cũ không có drive_file_id: không có gì
    để xóa. Raise DriveError nếu Drive không xóa được - gọi lại được vì file đã mất coi như xóa xong."""
    if preview_drive_file_id:
        google_drive.delete_file(preview_drive_file_id)
    if drive_file_id:
        google_drive.delete_file(drive_file_id)


def delete_many(rows: Sequence) -> tuple[list[int], google_drive.DriveError | None]:
    """Xóa song song file của các dòng (id, drive_file_id, preview_drive_file_id).

    Trả về id đã xóa xong và lỗi đầu tiên (nếu có)."""

    def _delete(row) -> google_drive.DriveError | None:
        try:
            delete_stored(row.drive_file_id, row.preview_drive_file_id)
        except google_drive.DriveError as exc:
            # Người gọi chỉ báo lỗi đầu tiên -> ghi nhật ký từng file để biết đủ file nào chưa xóa được
            logger.exception("Không xóa được file trên Drive: %s (dòng #%s)", row.drive_file_id, row.id)
            return exc
        return None

    with ThreadPoolExecutor(DELETE_PARALLEL) as pool:
        errors = list(pool.map(system_log.in_worker(_delete), rows))
    done = [row.id for row, error in zip(rows, errors) if error is None]
    return done, next((error for error in errors if error is not None), None)


def _extension(file_name: str) -> str:
    return Path(file_name).suffix.lower().lstrip(".")


MISSING_FILE = HTTPException(
    status_code=status.HTTP_404_NOT_FOUND,
    detail="Tài liệu này chưa có file trên Google Drive (dữ liệu cũ). Vui lòng upload lại file.",
)


def download_response(drive_file_id: str | None, file_name: str, *, inline: bool = False):
    """Trả file gốc từ Drive. inline=True: trình duyệt hiển thị luôn (xem trước PDF/ảnh) thay vì lưu về máy."""
    if not drive_file_id:
        raise MISSING_FILE
    media_type = MIME_TYPES.get(_extension(file_name), "application/octet-stream")
    disposition = "inline" if inline else "attachment"
    try:
        response = google_drive.open_download(drive_file_id)
    except google_drive.DriveError as exc:
        raise http_error(exc) from exc
    headers = {
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(file_name)}",
    }
    return StreamingResponse(google_drive.iter_download(response), media_type=media_type, headers=headers)


# ---------- Xem trước ----------
# PDF và ảnh: trình duyệt tự hiển thị file gốc. Word/Excel/PowerPoint: Drive chuyển sang PDF 1 lần, bản
# PDF lưu trên Drive cùng thư mục với file gốc (KHÔNG lưu trên ổ đĩa server), id ghi vào
# IssuedDocument.preview_drive_file_id. Bản PDF bị xóa cùng file gốc - xem delete_stored.

NATIVE_PREVIEW = {"pdf", "jpg", "jpeg", "png"}
_convert_locks: dict[object, threading.Lock] = {}
_convert_locks_guard = threading.Lock()


def needs_conversion(file_name: str) -> bool:
    return _extension(file_name) in google_drive.GOOGLE_NATIVE_TYPES


def conversion_lock(key: object) -> threading.Lock:
    """Nhiều người mở cùng 1 tài liệu lúc chưa có bản PDF -> chỉ chuyển đổi 1 lần."""
    with _convert_locks_guard:
        return _convert_locks.setdefault(key, threading.Lock())


def create_preview_pdf(drive_file_id: str, file_name: str) -> str:
    """Chuyển file Word/Excel/PowerPoint sang PDF và đưa bản PDF lên Drive. Trả về id file PDF."""
    stem = Path(file_name).stem
    try:
        pdf = google_drive.convert_to_pdf(drive_file_id, _extension(file_name), stem)
        stored = google_drive.upload_file(io.BytesIO(pdf), len(pdf), f"{stem} (xem trước).pdf", "application/pdf")
    except google_drive.DriveError as exc:
        raise http_error(exc) from exc
    return stored.id


def preview_pdf_response(preview_drive_file_id: str, file_name: str):
    """Trả bản PDF xem trước đã lưu trên Drive. Raise DriveFileNotFound khi file không còn (bị xóa tay)
    để người gọi tạo lại; lỗi Drive khác đổi thành HTTPException như thường."""
    try:
        response = google_drive.open_download(preview_drive_file_id)
    except google_drive.DriveFileNotFound:
        raise
    except google_drive.DriveError as exc:
        raise http_error(exc) from exc
    headers = {
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f"inline; filename*=UTF-8''{quote(Path(file_name).stem + ".pdf")}",
    }
    return StreamingResponse(google_drive.iter_download(response), media_type="application/pdf", headers=headers)


def preview_response(drive_file_id: str | None, file_name: str, preview_drive_file_id: str | None):
    if not drive_file_id:
        raise MISSING_FILE
    if _extension(file_name) in NATIVE_PREVIEW:
        return download_response(drive_file_id, file_name, inline=True)
    if not preview_drive_file_id:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Loại file này chưa xem trước được. Vui lòng tải về để xem.",
        )
    return download_response(preview_drive_file_id, f"{Path(file_name).stem}.pdf", inline=True)


# ---------- Xem trước dùng chung cho mọi bảng có file trên Drive ----------
# Bảng cần các cột id, drive_file_id, file_name, preview_drive_file_id (IssuedDocument,
# EmployeeDocument). Cột updated_at (nếu có) được giữ nguyên: tạo bản xem trước không phải là sửa.


def _keep_updated_at(model) -> dict:
    return {"updated_at": model.updated_at} if hasattr(model, "updated_at") else {}


def serve_preview(db: Session, model, row_id: int):
    """Trả bản xem trước của 1 dòng: PDF/ảnh trả file gốc; Word/Excel/PowerPoint trả bản PDF do Drive
    chuyển đổi (tạo lần đầu, lưu trên Drive, tự tạo lại nếu bị xóa tay). Người gọi đã kiểm tra quyền."""
    row = db.get(model, row_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu")
    drive_file_id, file_name = row.drive_file_id, row.file_name
    preview_id = row.preview_drive_file_id
    db.commit()  # không giữ kết nối DB trong lúc chuyển đổi / truyền file
    if needs_conversion(file_name) and drive_file_id:
        if preview_id:
            try:
                return preview_pdf_response(preview_id, file_name)
            except google_drive.DriveFileNotFound:
                logger.warning(
                    "Bản xem trước %s (%s %s) không còn trên Drive, tạo lại", preview_id, model.__tablename__, row_id
                )
                db.execute(
                    update(model)
                    .where(model.id == row_id, model.preview_drive_file_id == preview_id)
                    .values(preview_drive_file_id=None, **_keep_updated_at(model))
                )
                commit_system(db)
        preview_id = _ensure_preview_pdf(db, model, row_id, drive_file_id, file_name)
    return preview_response(drive_file_id, file_name, preview_id)


def _ensure_preview_pdf(db: Session, model, row_id: int, drive_file_id: str, file_name: str) -> str:
    with conversion_lock((model.__tablename__, row_id)):
        row = db.get(model, row_id)
        if row is not None and row.drive_file_id == drive_file_id and row.preview_drive_file_id:
            preview_id = row.preview_drive_file_id
            db.rollback()
            return preview_id
        db.rollback()  # trả kết nối DB trong lúc Drive chuyển đổi (vài giây)

        preview_id = create_preview_pdf(drive_file_id, file_name)
        row = db.get(model, row_id)
        if row is None or row.drive_file_id != drive_file_id or row.preview_drive_file_id:
            # Vừa bị thay file / xóa, hoặc người khác đã tạo bản xem trước -> bỏ bản vừa tạo
            existing = row.preview_drive_file_id if row is not None else None
            same_file = row is not None and row.drive_file_id == drive_file_id
            db.rollback()
            discard_uploaded(preview_id)
            if existing and same_file:
                return existing
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Tài liệu vừa được thay đổi. Vui lòng mở lại."
            )
        db.execute(
            update(model).where(model.id == row_id).values(preview_drive_file_id=preview_id, **_keep_updated_at(model))
        )
        commit_system(db)  # file đã tạo trên Drive nên phải lưu lại id, kể cả khi admin đang View By
        return preview_id
