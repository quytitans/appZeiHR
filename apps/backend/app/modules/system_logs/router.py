"""Nhật ký lỗi hệ thống: xem chỉ dành cho System Admin; tài khoản nào đăng nhập cũng gửi được lỗi giao diện của mình."""

from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.common import system_log
from app.common.access import ACCESS_ADMIN_ROLES
from app.common.dates import VN_TIMEZONE
from app.common.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.system_log import LogLevel, LogSource, SystemLog
from app.modules.system_logs.schemas import ClientErrorIn, SystemLogDetailOut, SystemLogPageOut

router = APIRouter(prefix="/system-logs", tags=["system-logs"])
admin_only = [Depends(require_roles(*ACCESS_ADMIN_ROLES))]


def _utc_start(day: date) -> datetime:
    """0h ngày đó theo giờ Việt Nam -> UTC."""
    return datetime.combine(day, time.min, VN_TIMEZONE).astimezone(timezone.utc).replace(tzinfo=None)


@router.get("", response_model=SystemLogPageOut, dependencies=admin_only)
def list_system_logs(
    search: str = Query("", max_length=200),
    level: LogLevel | None = None,
    source: LogSource | None = None,
    feature: str | None = Query(None, max_length=100),
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    conditions = []
    if keyword := search.strip():
        escaped = keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        columns = (
            SystemLog.code, SystemLog.message, SystemLog.path, SystemLog.location,
            SystemLog.username, SystemLog.user_name, SystemLog.ip,
        )
        conditions.append(or_(*(column.like(f"%{escaped}%") for column in columns)))
    if source:
        conditions.append(SystemLog.source == source)
    if feature:
        conditions.append(SystemLog.feature == feature)
    # Lỗi gộp nhiều lần: tính là nằm trong khoảng nếu có xảy ra trong khoảng đó
    if date_from:
        conditions.append(SystemLog.last_seen_at >= _utc_start(date_from))
    if date_to:
        conditions.append(SystemLog.created_at < _utc_start(date_to + timedelta(days=1)))

    counts = dict(
        db.execute(select(SystemLog.level, func.count()).where(*conditions).group_by(SystemLog.level)).all()
    )
    if level:
        conditions.append(SystemLog.level == level)
    items = db.scalars(
        select(SystemLog)
        .where(*conditions)
        .order_by(SystemLog.last_seen_at.desc(), SystemLog.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return SystemLogPageOut(
        items=items,
        total=counts.get(level, 0) if level else sum(counts.values()),
        error_count=counts.get(LogLevel.ERROR, 0),
        warning_count=counts.get(LogLevel.WARNING, 0),
        features=sorted(db.scalars(select(SystemLog.feature).distinct())),
        retention_months=system_log.RETENTION_MONTHS,
    )


@router.post("/client", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_user)])
def report_client_error(payload: ClientErrorIn):
    """Giao diện bị lỗi trong trình duyệt (gọi tự động từ src/lib/errorReporter.ts)."""
    system_log.record(
        LogLevel.ERROR,
        payload.message,
        source=LogSource.CLIENT,
        feature="Giao diện",
        hint="Lỗi hiển thị trong trình duyệt của người dùng. Bấm “Copy chi tiết” và gửi cho người phát triển.",
        error_type=payload.error_type,
        traceback="\n".join(filter(None, [payload.stack, payload.component_stack])),
    )


@router.get("/{log_id}", response_model=SystemLogDetailOut, dependencies=admin_only)
def get_system_log(log_id: int, db: Session = Depends(get_db)):
    log = db.get(SystemLog, log_id)
    if log is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy dòng nhật ký này (có thể đã quá hạn lưu)")
    return log
