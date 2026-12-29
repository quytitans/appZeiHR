"""Ghi nhật ký lỗi vào DB (bảng system_logs) - xem ở trang Quản trị › Nhật ký lỗi.

Tự động, chức năng mới KHÔNG phải làm gì thêm:
- Lỗi ngoài dự kiến (500), HTTPException, dữ liệu gửi lên sai (422): install() gắn vào app.
- logger.warning / error / exception của mọi module trong "app.".
Chỉ gọi tay record() khi API trả 200 nhưng kết quả có lỗi (vd nhập Excel có dòng lỗi).

Không bao giờ ghi nội dung request (mật khẩu, CCCD...). Ghi log hỏng thì bỏ qua, không làm hỏng request.
"""

import hashlib
import json
import logging
import re
import secrets
import threading
import traceback as tb
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler, request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from sqlalchemy import delete, select, update
from sqlalchemy.exc import DataError, IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import JSONResponse

from app.common.dates import VN_TIMEZONE
from app.common.view_as import VIEW_AS_INVALID, VIEW_AS_NO_PERSONAL, VIEW_AS_READ_ONLY
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.system_log import LogLevel, LogSource, SystemLog

# Lỗi của chính bộ ghi log: chỉ ra console, không quay lại DB
console = logging.getLogger("uvicorn.error")

RETENTION_MONTHS = 6
MERGE_WINDOW = timedelta(minutes=10)
MAX_TRACEBACK = 20_000
MAX_MESSAGE = 4_000
PAGE_HEADER = "x-page"
SERVER_ERROR = "Máy chủ gặp lỗi khi xử lý yêu cầu. Mã lỗi: {code}. Vui lòng gửi mã này cho quản trị viên."


# ---------- Thông tin request đang chạy ----------


@dataclass
class RequestInfo:
    method: str | None = None
    path: str | None = None
    page: str | None = None
    ip: str | None = None
    user_agent: str | None = None
    user_id: int | None = None
    username: str | None = None
    user_name: str | None = None


# Endpoint chạy ở luồng khác nhận bản sao context nhưng vẫn trỏ cùng 1 object -> gán user vào đó là thấy ở mọi nơi
_current: ContextVar[RequestInfo | None] = ContextVar("system_log_request", default=None)


def set_user(user) -> None:
    info = _current.get()
    if info is not None:
        info.user_id, info.username = user.id, user.username
        info.user_name = user.employee.full_name if user.employee else None


def in_worker(fn):
    """Bọc hàm chạy trong ThreadPoolExecutor để log ghi từ luồng đó vẫn biết request / người thao tác."""
    info = _current.get()

    def run(*args):
        token = _current.set(info)
        try:
            return fn(*args)
        finally:
            _current.reset(token)

    return run


# ---------- Diễn giải ----------

# Tiền tố đường dẫn (sau /api/v1) -> tên chức năng; khớp từ trên xuống
FEATURES = (
    ("/personnel/employees/import", "Nhập nhân sự từ Excel"),
    ("/personnel/departments", "Phòng ban & chức danh"),
    ("/personnel/positions", "Phòng ban & chức danh"),
    ("/personnel", "Hồ sơ nhân sự"),
    ("/documents", "Tài liệu văn bản ban hành"),
    ("/attendance", "Chấm công & Nghỉ phép"),
    ("/benefits", "Phúc lợi"),
    ("/contracts", "Hợp đồng"),
    ("/access", "Phân quyền"),
    ("/users", "Quản lý admin"),
    ("/training", "Đào tạo nội bộ"),
    ("/dev-requests", "Gửi yêu cầu phát triển"),
    ("/auth", "Đăng nhập & tài khoản"),
    ("/dev-tools", "Đăng nhập & tài khoản"),
    ("/system-logs", "Nhật ký lỗi"),
    ("/system-status", "Tình trạng hệ thống"),
)
OTHER_FEATURE = "Hệ thống"
FEATURE_NAMES = tuple(dict.fromkeys([name for _, name in FEATURES] + [OTHER_FEATURE]))


def feature_of(path: str | None) -> str:
    path = (path or "").removeprefix(settings.API_V1_PREFIX)
    if path.endswith("/import-files"):
        return FEATURES[0][1]
    return next((name for prefix, name in FEATURES if path.startswith(prefix)), OTHER_FEATURE)


_STATUS_HINTS = {
    400: "Yêu cầu không hợp lệ với dữ liệu hiện tại. Xem nội dung lỗi để biết cần sửa gì.",
    401: "Sai tài khoản hoặc mật khẩu. Nếu lặp lại nhiều lần từ 1 IP lạ, có thể ai đó đang dò mật khẩu.",
    403: "Tài khoản không đủ quyền. Nếu cần cấp quyền: Quản trị › Quản lý phân quyền.",
    404: "Đối tượng không tồn tại, đã bị xóa, hoặc người này không được phân quyền xem (hệ thống cố ý trả 404).",
    409: "Dữ liệu trùng hoặc vừa bị người khác thay đổi. Tải lại trang rồi thử lại.",
    413: "File vượt dung lượng cho phép.",
    415: "Sai loại file.",
    422: "Dữ liệu gửi lên thiếu hoặc sai định dạng. Xem danh sách trường lỗi bên dưới.",
    423: "Tài liệu đang bị khóa tạm thời.",
    429: "Hệ thống đang bận, thử lại sau ít phút.",
}
_DRIVE_HINT = (
    "Lỗi từ Google Drive. Kiểm tra: token OAuth còn hạn không (app Google ở chế độ Testing hết hạn sau 7 ngày), "
    "thư mục Drive còn tồn tại không, dung lượng Drive còn trống không."
)


def _chain(exc: BaseException) -> list[BaseException]:
    chain = [exc]
    while (nxt := chain[-1].__cause__ or chain[-1].__context__) is not None and nxt not in chain:
        chain.append(nxt)
    return chain


def _hint(exc: BaseException | None, status_code: int | None) -> str | None:
    for item in _chain(exc) if exc else ():
        if type(item).__module__ == "app.common.google_drive":
            return _DRIVE_HINT
        if isinstance(item, IntegrityError):
            return "Dữ liệu bị trùng, hoặc đang được nơi khác sử dụng nên database không cho ghi."
        if isinstance(item, DataError):
            return "Giá trị quá dài hoặc sai kiểu so với cột trong database."
        if isinstance(item, OperationalError):
            return "Không kết nối được hoặc database quá tải / bị khóa. Kiểm tra dịch vụ MySQL và dung lượng ổ đĩa."
        if isinstance(item, SQLAlchemyError):
            return "Lỗi truy vấn database. Có thể thiếu migration hoặc lỗi code."
    if status_code in _STATUS_HINTS:
        return _STATUS_HINTS[status_code]
    if exc is not None and (status_code is None or status_code >= 500):
        return "Lỗi ngoài dự kiến trong code. Bấm “Copy chi tiết” và gửi cho người phát triển."
    return None


_SECRET = re.compile(r"(?i)\b(password|token|secret|authorization|api_key|refresh_token)(['\"]?\s*[=:]\s*)(['\"]?)[^\s'\"&,;)}]+")
_BEARER = re.compile(r"(?i)\bbearer\s+[\w.\-]+")
_PYDANTIC_INPUT = re.compile(r"input_value=.*?(?=, input_type=)", re.S)


def _clean(text: str) -> str:
    """Che mật khẩu / token và giá trị người dùng nhập mà thư viện in kèm trong câu lỗi."""
    text = _PYDANTIC_INPUT.sub("input_value=***", text)
    return _SECRET.sub(r"\1\2\3***", _BEARER.sub("Bearer ***", text))


def _location(exc: BaseException) -> str | None:
    """Dòng code của app gần chỗ phát sinh lỗi nhất, vd app/modules/personnel/importer.py:330 (import_row)."""
    for item in reversed(_chain(exc)):
        for frame in reversed(tb.extract_tb(item.__traceback__)):
            name = frame.filename.replace("\\", "/")
            if "/site-packages/" not in name and "/app/" in name and not name.endswith("common/system_log.py"):
                return f"app/{name.rsplit('/app/', 1)[1]}:{frame.lineno} ({frame.name})"
    return None


def _format_traceback(exc: BaseException) -> str:
    text = _clean("".join(tb.format_exception(exc)))
    # Phần cuối (chỗ lỗi) quan trọng hơn phần đầu
    return text if len(text) <= MAX_TRACEBACK else "...\n" + text[-MAX_TRACEBACK:]


# ---------- Ghi ----------


def _cut(text: str | None, length: int) -> str | None:
    return text[:length] if text else None


def record(
    level: LogLevel,
    message: str,
    *,
    source: LogSource = LogSource.API,
    feature: str | None = None,
    hint: str | None = None,
    status_code: int | None = None,
    exc: BaseException | None = None,
    with_traceback: bool = False,
    error_type: str | None = None,
    location: str | None = None,
    traceback: str | None = None,
    details: dict | None = None,
    merge_details: bool = False,
) -> str | None:
    """Ghi 1 lỗi, trả về mã lỗi (None nếu ghi hỏng). merge_details: gộp cả khi details khác nhau."""
    try:
        info = _current.get() or RequestInfo()
        row = dict(
            level=level,
            source=source,
            feature=_cut(feature, 100) or feature_of(info.path),
            message=_clean(message)[:MAX_MESSAGE] or "(không có nội dung)",
            hint=hint or _hint(exc, status_code),
            # Lỗi giao diện: request hiện tại chỉ là request gửi log, chỗ lỗi là trang đang mở
            method=None if source == LogSource.CLIENT else info.method,
            path=None if source == LogSource.CLIENT else _cut(info.path, 500),
            status_code=status_code,
            page=_cut(info.page, 500),
            error_type=_cut(error_type or (type(exc).__name__ if exc else None), 200),
            location=_cut(location or (_location(exc) if exc else None), 300),
            traceback=_format_traceback(exc) if exc and with_traceback else _cut(_clean(traceback or ""), MAX_TRACEBACK),
            details=details,
            user_id=info.user_id,
            username=_cut(info.username, 255),
            user_name=_cut(info.user_name, 255),
            ip=_cut(info.ip, 64),
        )
        same = {k: v for k, v in row.items() if k != "traceback" and not (merge_details and k == "details")}
        fingerprint = hashlib.sha256(json.dumps(same, sort_keys=True, default=str).encode()).hexdigest()
        now = datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)
        with SessionLocal() as db:
            existing = db.execute(
                select(SystemLog.id, SystemLog.code)
                .where(SystemLog.fingerprint == fingerprint, SystemLog.last_seen_at >= now - MERGE_WINDOW)
                .order_by(SystemLog.id.desc())
                .limit(1)
            ).first()
            if existing:
                db.execute(
                    update(SystemLog)
                    .where(SystemLog.id == existing.id)
                    .values(occurrences=SystemLog.occurrences + 1, last_seen_at=now)
                )
                code = existing.code
            else:
                code = secrets.token_hex(4).upper()
                db.add(
                    SystemLog(
                        **row,
                        code=code,
                        fingerprint=fingerprint,
                        created_at=now,
                        last_seen_at=now,
                        user_agent=_cut(info.user_agent, 300),
                    )
                )
            db.commit()
        return code
    except Exception:
        console.exception("Không ghi được nhật ký lỗi: %s", message[:300])
        return None


class _DbLogHandler(logging.Handler):
    """Đưa logger.warning/error/exception của các module "app." vào nhật ký."""

    def emit(self, entry: logging.LogRecord) -> None:
        exc = entry.exc_info[1] if entry.exc_info else None
        path = entry.pathname.replace("\\", "/")
        where = f"app/{path.rsplit('/app/', 1)[1]}" if "/app/" in path else path
        info = _current.get()
        record(
            LogLevel.ERROR if entry.levelno >= logging.ERROR else LogLevel.WARNING,
            entry.getMessage(),
            source=LogSource.SYSTEM,
            feature="Google Drive" if entry.name == "app.common.google_drive" and info is None else None,
            hint=_DRIVE_HINT if entry.name == "app.common.google_drive" else None,
            exc=exc,
            with_traceback=exc is not None,
            location=f"{where}:{entry.lineno} ({entry.funcName})",
        )


# ---------- Gắn vào app ----------


class _Middleware:
    """Ghi nhận request đang chạy; bắt lỗi ngoài dự kiến. Phải nằm TRONG CORSMiddleware để máy dev (khác cổng)
    vẫn đọc được câu báo lỗi 500."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope)
        _current.set(
            RequestInfo(
                method=request.method,
                path=request.url.path,
                page=request.headers.get(PAGE_HEADER),
                ip=request.client.host if request.client else None,
                user_agent=request.headers.get("user-agent"),
            )
        )
        started = False

        async def send_tracked(message):
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, send_tracked)
        except Exception as exc:
            console.exception("Lỗi ngoài dự kiến: %s %s", request.method, request.url.path)
            code = await run_in_threadpool(_record_crash, exc)
            if started:
                raise
            detail = SERVER_ERROR.format(code=code or "không ghi được")
            await JSONResponse({"detail": detail}, status_code=500)(scope, receive, send)


def _record_crash(exc: Exception) -> str | None:
    return record(LogLevel.ERROR, f"{type(exc).__name__}: {exc}", status_code=500, exc=exc, with_traceback=True)


def _should_skip(request: Request, exc: StarletteHTTPException) -> bool:
    # Đường dẫn không có trong hệ thống: bot dò quét, không phải lỗi của app
    # (request của giao diện luôn kèm header X-Page: gọi nhầm API thì vẫn phải ghi)
    if exc.status_code < 400:
        return True
    if request.scope.get("route") is None or exc.status_code == 405:
        return PAGE_HEADER not in request.headers
    # Hết phiên đăng nhập là bình thường; chỉ giữ lần đăng nhập sai
    if exc.status_code == 401:
        return not request.url.path.endswith("/auth/login")
    if exc.status_code == 403 and exc.detail in ("PASSWORD_CHANGE_REQUIRED", VIEW_AS_INVALID, VIEW_AS_READ_ONLY, VIEW_AS_NO_PERSONAL):
        return True
    # Người chưa có ảnh đại diện
    return exc.status_code == 404 and request.url.path.endswith("/avatar")


async def _on_http_exception(request: Request, exc: StarletteHTTPException):
    if not _should_skip(request, exc):
        broken = exc.status_code >= 500
        await run_in_threadpool(
            record,
            LogLevel.ERROR if broken else LogLevel.WARNING,
            exc.detail if isinstance(exc.detail, str) else json.dumps(exc.detail, ensure_ascii=False),
            status_code=exc.status_code,
            exc=exc,
            with_traceback=broken,
        )
    return await http_exception_handler(request, exc)


def _field_errors(exc: RequestValidationError) -> list[dict]:
    """Trường nào sai, vì sao. KHÔNG kèm giá trị đã nhập."""
    return [
        {"field": ".".join(str(part) for part in error["loc"]), "error": error["msg"], "type": error["type"]}
        for error in exc.errors()[:50]
    ]


async def _on_validation_error(request: Request, exc: RequestValidationError):
    fields = _field_errors(exc)
    names = ", ".join(dict.fromkeys(f["field"].removeprefix("body.").removeprefix("query.") for f in fields))
    await run_in_threadpool(
        record,
        LogLevel.WARNING,
        f"Dữ liệu gửi lên không hợp lệ ở: {names}",
        status_code=422,
        error_type="RequestValidationError",
        details={"fields": fields},
    )
    return await request_validation_exception_handler(request, exc)


def install(app: FastAPI) -> None:
    """Gọi TRƯỚC khi thêm CORSMiddleware (thêm sau = nằm ngoài)."""
    app.add_middleware(_Middleware)
    app.add_exception_handler(StarletteHTTPException, _on_http_exception)
    app.add_exception_handler(RequestValidationError, _on_validation_error)
    app_logger = logging.getLogger("app")
    if not any(isinstance(h, _DbLogHandler) for h in app_logger.handlers):
        app_logger.addHandler(_DbLogHandler(level=logging.WARNING))
        # Đã gắn handler riêng thì Python không tự in ra console nữa -> thêm lại để vẫn thấy trong docker logs
        app_logger.addHandler(logging.StreamHandler())


# ---------- Dọn log cũ ----------


def retention_cutoff(now: datetime | None = None) -> datetime:
    """Mốc xóa (giờ UTC): đầu tháng này (giờ VN) lùi RETENTION_MONTHS tháng. Chỉ đổi khi sang tháng mới, nên
    đầu mỗi tháng đúng 1 tháng cũ nhất bị xóa."""
    now = (now or datetime.now(timezone.utc)).astimezone(VN_TIMEZONE)
    months = now.year * 12 + now.month - 1 - RETENTION_MONTHS
    start = datetime(months // 12, months % 12 + 1, 1, tzinfo=VN_TIMEZONE)
    return start.astimezone(timezone.utc).replace(tzinfo=None)


def purge_expired(db: Session, now: datetime | None = None) -> int:
    cutoff, total = retention_cutoff(now), 0
    while True:
        # Xóa từng đợt nhỏ để không khóa bảng lâu
        ids = db.scalars(select(SystemLog.id).where(SystemLog.last_seen_at < cutoff).limit(2000)).all()
        if not ids:
            return total
        total += db.execute(delete(SystemLog).where(SystemLog.id.in_(ids))).rowcount
        db.commit()


def _next_check_seconds(now: datetime) -> float:
    """Tới 0h05 ngày 1 tháng sau, nhưng tối đa 6 giờ (lần trước lỗi thì thử lại sớm)."""
    local = now.astimezone(VN_TIMEZONE)
    year, month = (local.year + 1, 1) if local.month == 12 else (local.year, local.month + 1)
    return min((datetime(year, month, 1, 0, 5, tzinfo=VN_TIMEZONE) - local).total_seconds(), 6 * 3600)


def run_cleanup(stop: threading.Event) -> None:
    """Luồng nền: dọn lúc khởi động rồi đầu mỗi tháng. Nhiều worker cùng chạy cũng không sao (xóa lặp lại vô hại)."""
    while not stop.is_set():
        try:
            with SessionLocal() as db:
                deleted = purge_expired(db)
            if deleted:
                console.info("Đã dọn %s dòng nhật ký lỗi quá %s tháng", deleted, RETENTION_MONTHS)
        except Exception:
            console.exception("Không dọn được nhật ký lỗi cũ")
        stop.wait(_next_check_seconds(datetime.now(timezone.utc)))
