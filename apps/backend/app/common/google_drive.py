"""Lưu file thật của Tài liệu văn bản ban hành trên Google Drive (DB chỉ giữ thông tin + link).

Gọi thẳng Drive API v3 bằng httpx. File luôn ở chế độ riêng tư: người dùng tải qua backend
(có kiểm tra quyền), không qua link Drive. Hai cách đăng nhập, cấu hình 1 trong 2 (xem README):
- OAuth của 1 tài khoản Google (GOOGLE_OAUTH_*): file tính vào dung lượng tài khoản đó.
- Service account (GOOGLE_SERVICE_ACCOUNT_FILE): thư mục đích PHẢI nằm trong Shared Drive, vì
  service account không có dung lượng riêng.
"""

import json
import logging
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import BinaryIO

import httpx
from jose import jwt

from app.common.dates import VN_TIMEZONE
from app.core.config import settings

logger = logging.getLogger(__name__)

TOKEN_URL = "https://oauth2.googleapis.com/token"
FILES_URL = "https://www.googleapis.com/drive/v3/files"
ABOUT_URL = "https://www.googleapis.com/drive/v3/about"
UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"
SCOPE = "https://www.googleapis.com/auth/drive"

CHUNK_SIZE = 1024 * 1024
MAX_ATTEMPTS = 4
RATE_LIMIT_REASONS = {"rateLimitExceeded", "userRateLimitExceeded"}

# Client dùng chung (thread-safe) để tái sử dụng kết nối; timeout tính cho từng lần đọc/ghi
_client = httpx.Client(timeout=httpx.Timeout(60, connect=10))
_token_lock = threading.Lock()
_token: tuple[str, float] | None = None
# Lúc refresh token hết hạn (epoch); None = không giới hạn. Google báo kèm mỗi lần cấp access token
_refresh_expires_at: float | None = None


class DriveError(Exception):
    """Lỗi Drive, message viết sẵn cho người dùng đọc."""


class DriveFileNotFound(DriveError):
    """File (hoặc thư mục) không còn trên Drive - vd bị xóa tay."""


class DriveNotConfigured(DriveError):
    def __init__(self) -> None:
        super().__init__("Chưa cấu hình Google Drive. Liên hệ quản trị hệ thống.")


@dataclass
class DriveFile:
    id: str
    link: str


def _has_oauth() -> bool:
    return bool(
        settings.GOOGLE_OAUTH_CLIENT_ID and settings.GOOGLE_OAUTH_CLIENT_SECRET and settings.GOOGLE_OAUTH_REFRESH_TOKEN
    )


def is_configured() -> bool:
    return bool(settings.GOOGLE_DRIVE_FOLDER_ID and (_has_oauth() or settings.GOOGLE_SERVICE_ACCOUNT_FILE))


# ---------- Đăng nhập ----------


def _token_request_body() -> dict[str, str]:
    if _has_oauth():
        return {
            "grant_type": "refresh_token",
            "client_id": settings.GOOGLE_OAUTH_CLIENT_ID,
            "client_secret": settings.GOOGLE_OAUTH_CLIENT_SECRET,
            "refresh_token": settings.GOOGLE_OAUTH_REFRESH_TOKEN,
        }
    try:
        account = json.loads(Path(settings.GOOGLE_SERVICE_ACCOUNT_FILE).read_text(encoding="utf-8"))
        now = int(time.time())
        claims = {"iss": account["client_email"], "scope": SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 3600}
        assertion = jwt.encode(claims, account["private_key"], algorithm="RS256")
    except Exception as exc:
        logger.exception("Không đọc được GOOGLE_SERVICE_ACCOUNT_FILE")
        raise DriveError("File service account của Google không hợp lệ. Liên hệ quản trị hệ thống.") from exc
    return {"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion}


def _access_token(rejected: str | None = None) -> str:
    """Access token còn hạn (cache chung). `rejected`: token vừa bị Google trả 401, buộc lấy mới."""
    global _token, _refresh_expires_at
    if not is_configured():
        raise DriveNotConfigured()
    with _token_lock:
        if _token and _token[1] > time.time() and _token[0] != rejected:
            return _token[0]
        try:
            response = _client.post(TOKEN_URL, data=_token_request_body())
        except httpx.TransportError as exc:
            raise DriveError("Không kết nối được tới Google Drive. Vui lòng thử lại.") from exc
        if response.status_code != 200:
            logger.error("Google từ chối cấp token: %s %s", response.status_code, response.text)
            raise DriveError("Google Drive từ chối đăng nhập. Quản trị hệ thống cần kiểm tra lại cấu hình.")
        data = response.json()
        _token = (data["access_token"], time.time() + data.get("expires_in", 3600) - 120)
        lifetime = data.get("refresh_token_expires_in")
        _refresh_expires_at = time.time() + lifetime if lifetime else None
        return _token[0]


# ---------- Gọi API ----------


def _error_reason(response: httpx.Response) -> str:
    try:
        return response.json()["error"]["errors"][0]["reason"]
    except Exception:
        return ""


def _is_retryable(response: httpx.Response) -> bool:
    if response.status_code == 429 or response.status_code >= 500:
        return True
    return response.status_code == 403 and _error_reason(response) in RATE_LIMIT_REASONS


def _backoff(attempt: int) -> None:
    time.sleep(2**attempt)


def _to_error(response: httpx.Response) -> DriveError:
    reason = _error_reason(response)
    logger.error("Drive API lỗi %s: %s", response.status_code, response.text)
    if _is_retryable(response):
        return DriveError("Google Drive đang quá tải. Vui lòng thử lại sau ít phút.")
    if reason == "storageQuotaExceeded":
        return DriveError("Google Drive đã hết dung lượng (hoặc service account không dùng Shared Drive).")
    if response.status_code == 404:
        return DriveFileNotFound("Không tìm thấy thư mục hoặc file trên Google Drive.")
    if response.status_code == 403:
        return DriveError("Tài khoản Google đang dùng không đủ quyền trên thư mục Drive.")
    return DriveError("Google Drive báo lỗi. Vui lòng thử lại.")


def _request(method: str, url: str, *, stream: bool = False, **kwargs) -> httpx.Response:
    """Gọi Drive, tự làm mới token khi 401 và thử lại khi quá tải / rớt mạng. Trả cả response lỗi 4xx."""
    token = _access_token()
    headers = kwargs.pop("headers", {})
    for attempt in range(MAX_ATTEMPTS):
        last = attempt == MAX_ATTEMPTS - 1
        request = _client.build_request(method, url, headers={**headers, "Authorization": f"Bearer {token}"}, **kwargs)
        try:
            response = _client.send(request, stream=stream)
            if stream and response.status_code >= 400:
                response.read()
        except httpx.TransportError as exc:
            if last:
                raise DriveError("Không kết nối được tới Google Drive. Vui lòng thử lại.") from exc
            _backoff(attempt)
            continue
        if response.status_code == 401 and not last:
            token = _access_token(rejected=token)
        elif _is_retryable(response) and not last:
            _backoff(attempt)
        else:
            return response
    raise AssertionError("unreachable")


def _read_from(file: BinaryIO, offset: int) -> Iterator[bytes]:
    file.seek(offset)
    while chunk := file.read(CHUNK_SIZE):
        yield chunk


def _received_bytes(response: httpx.Response) -> int:
    """Số byte Drive đã nhận, từ header `Range: bytes=0-12345` của phản hồi 308 (không có = 0)."""
    received = response.headers.get("Range")
    return int(received.rsplit("-", 1)[1]) + 1 if received else 0


def upload_file(
    file: BinaryIO, size: int, name: str, mime_type: str, *, folder_id: str | None = None
) -> DriveFile:
    """Upload theo giao thức resumable: đứt giữa chừng thì gửi tiếp từ byte đã nhận, không tạo file trùng."""
    start = _request(
        "POST",
        UPLOAD_URL,
        params={"uploadType": "resumable", "supportsAllDrives": "true", "fields": "id,webViewLink"},
        headers={"X-Upload-Content-Type": mime_type, "X-Upload-Content-Length": str(size)},
        json={"name": name, "mimeType": mime_type, "parents": [folder_id or settings.GOOGLE_DRIVE_FOLDER_ID]},
    )
    if start.status_code != 200:
        raise _to_error(start)
    session_url = start.headers["Location"]

    offset = 0
    for attempt in range(MAX_ATTEMPTS):
        try:
            response = None
            if attempt:
                _backoff(attempt - 1)
                # Hỏi Drive đã nhận tới đâu (có thể đã xong, chỉ mất phản hồi)
                response = _client.put(session_url, headers={"Content-Range": f"bytes */{size}"})
                if response.status_code == 308:
                    offset = _received_bytes(response)
            if response is None or response.status_code == 308:
                response = _client.put(
                    session_url,
                    content=_read_from(file, offset),
                    headers={
                        "Content-Length": str(size - offset),
                        "Content-Range": f"bytes {offset}-{size - 1}/{size}",
                    },
                )
        except httpx.TransportError:
            logger.warning("Rớt kết nối khi upload lên Drive (lần %s)", attempt + 1)
            continue
        if response.status_code in (200, 201):
            data = response.json()
            link = data.get("webViewLink") or f"https://drive.google.com/file/d/{data['id']}/view"
            return DriveFile(id=data["id"], link=link)
        if response.status_code != 308 and not _is_retryable(response):
            raise _to_error(response)
    raise DriveError("Kết nối tới Google Drive không ổn định. Vui lòng thử lại.")


def delete_file(file_id: str) -> None:
    """Xóa hẳn (không qua thùng rác của Drive). File đã mất từ trước coi như xóa xong."""
    response = _request("DELETE", f"{FILES_URL}/{file_id}", params={"supportsAllDrives": "true"})
    if response.status_code not in (200, 204, 404):
        raise _to_error(response)


def open_download(file_id: str) -> httpx.Response:
    """Response dạng stream; người gọi phải đọc hết (iter_download) hoặc close()."""
    params = {"alt": "media", "supportsAllDrives": "true"}
    response = _request("GET", f"{FILES_URL}/{file_id}", stream=True, params=params)
    if response.status_code != 200:
        raise _to_error(response)
    return response


def iter_download(response: httpx.Response) -> Iterator[bytes]:
    try:
        yield from response.iter_bytes(CHUNK_SIZE)
    finally:
        response.close()


def warm_up() -> None:
    """Lấy sẵn access token (nếu token đang giữ hết hạn)."""
    _access_token()


def token_expires_at() -> datetime | None:
    """Hạn của mã kết nối theo giờ Việt Nam; None = không giới hạn. Gọi sau warm_up()."""
    if _refresh_expires_at is None:
        return None
    return datetime.fromtimestamp(_refresh_expires_at, VN_TIMEZONE).replace(tzinfo=None, microsecond=0)


def get_about() -> dict:
    """Tài khoản Google đang kết nối và dung lượng (tính cả Gmail, Google Photos)."""
    response = _request("GET", ABOUT_URL, params={"fields": "user(emailAddress),storageQuota"})
    if response.status_code != 200:
        raise _to_error(response)
    return response.json()


def list_files(query: str, fields: str) -> list[dict]:
    files, page_token = [], None
    while True:
        params = {"q": query, "fields": f"nextPageToken,files({fields})", "pageSize": 1000}
        if page_token:
            params["pageToken"] = page_token
        response = _request("GET", FILES_URL, params=params)
        if response.status_code != 200:
            raise _to_error(response)
        data = response.json()
        files += data["files"]
        page_token = data.get("nextPageToken")
        if not page_token:
            return files


def get_size(file_id: str) -> int | None:
    """Dung lượng file (byte) - dùng cho tài liệu cũ chưa lưu dung lượng."""
    response = _request("GET", f"{FILES_URL}/{file_id}", params={"fields": "size", "supportsAllDrives": "true"})
    if response.status_code != 200:
        raise _to_error(response)
    size = response.json().get("size")
    return int(size) if size is not None else None


# Loại file Google tương ứng để Drive chuyển đổi được sang PDF
GOOGLE_NATIVE_TYPES = {
    "doc": "application/vnd.google-apps.document",
    "docx": "application/vnd.google-apps.document",
    "xls": "application/vnd.google-apps.spreadsheet",
    "xlsx": "application/vnd.google-apps.spreadsheet",
    "ppt": "application/vnd.google-apps.presentation",
    "pptx": "application/vnd.google-apps.presentation",
}


def convert_to_pdf(file_id: str, extension: str, title: str) -> bytes:
    """Chuyển file Word/Excel/PowerPoint sang PDF để xem trước: Drive tạo 1 bản sao dạng Google Docs/
    Sheets/Slides, xuất ra PDF, rồi xóa bản sao. File gốc không bị đụng tới."""
    copy = _request(
        "POST",
        f"{FILES_URL}/{file_id}/copy",
        params={"supportsAllDrives": "true", "fields": "id"},
        json={
            # Tên bản sao thành tiêu đề của file PDF (hiện trên thanh trình xem PDF)
            "name": title,
            "mimeType": GOOGLE_NATIVE_TYPES[extension],
            "parents": [settings.GOOGLE_DRIVE_FOLDER_ID],
        },
    )
    if copy.status_code != 200:
        raise _to_error(copy)
    copy_id = copy.json()["id"]
    try:
        exported = _request("GET", f"{FILES_URL}/{copy_id}/export", params={"mimeType": "application/pdf"})
        if exported.status_code != 200:
            if _error_reason(exported) == "exportSizeLimitExceeded":
                raise DriveError("File quá lớn để xem trước. Vui lòng tải về để xem.")
            raise _to_error(exported)
        return exported.content
    finally:
        try:
            delete_file(copy_id)
        except DriveError:
            logger.exception("Không xóa được bản sao xem trước trên Drive, cần xóa tay: %s", copy_id)
