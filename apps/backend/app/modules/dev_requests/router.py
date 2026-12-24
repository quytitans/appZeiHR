"""Gửi yêu cầu / đề xuất phát triển tới quản trị viên.

- Người được phân quyền chức năng "dev-requests": gửi đề xuất, xem danh sách đề xuất của chính mình;
  sửa / xóa được khi đề xuất còn "Mới".
- System Admin (ACCESS_ADMIN_ROLES): xem mọi đề xuất, đổi trạng thái (Từ chối phải kèm lý do);
  KHÔNG sửa / xóa đề xuất (403).
- Đề xuất của người khác trả 404 (không lộ sự tồn tại).
"""

from datetime import date, datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, case, func, or_
from sqlalchemy.orm import Session, joinedload

from app.common.access import is_access_admin, require_module_access
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.dev_request import DevRequest, DevRequestPriority, DevRequestStatus
from app.models.personnel import Employee
from app.models.user import User
from app.modules.dev_requests.schemas import (
    DevRequestCounts,
    DevRequestIn,
    DevRequestOut,
    DevRequestPageOut,
    DevRequestStatusIn,
)

router = APIRouter(
    prefix="/dev-requests",
    tags=["dev-requests"],
    dependencies=[Depends(get_current_user), Depends(require_module_access("dev-requests"))],
)


def _can_edit(item: DevRequest, user: User) -> bool:
    """Sửa nội dung: chỉ người gửi, khi đề xuất còn "Mới". System Admin không sửa / xóa (chỉ đổi trạng thái)."""
    return (
        not is_access_admin(user) and item.created_by_id == user.id and item.status == DevRequestStatus.NEW
    )


def _can_delete(item: DevRequest, user: User) -> bool:
    """Xóa: cùng quy tắc với sửa - chỉ người gửi, khi còn "Mới". System Admin không xóa."""
    return _can_edit(item, user)


def _out(item: DevRequest, user: User) -> DevRequestOut:
    author = item.created_by
    return DevRequestOut.model_validate(item).model_copy(
        update={
            "created_by_name": author.employee.full_name if author and author.employee else None,
            "created_by_username": author.username if author else None,
            "can_edit": _can_edit(item, user),
            "can_delete": _can_delete(item, user),
        }
    )


def _apply_status(item: DevRequest, new_status: DevRequestStatus, reason: str | None) -> None:
    """Đổi trạng thái; "Từ chối" bắt buộc kèm lý do (đổi sang trạng thái khác thì xóa lý do)."""
    if new_status == DevRequestStatus.REJECTED:
        reason = (reason or "").strip()
        if not reason:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Cần nhập lý do từ chối đề xuất"
            )
        item.reject_reason = reason
    else:
        item.reject_reason = None
    item.status = new_status


def _get_visible(db: Session, request_id: int, user: User) -> DevRequest:
    item = db.get(DevRequest, request_id)
    if item is None or (not is_access_admin(user) and item.created_by_id != user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đề xuất")
    return item


def _get_editable(db: Session, request_id: int, user: User) -> DevRequest:
    """Dùng cho cả sửa và xóa: chỉ người gửi, khi đề xuất còn "Mới"."""
    item = _get_visible(db, request_id, user)
    if is_access_admin(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Quản trị hệ thống không sửa / xóa đề xuất, chỉ đổi trạng thái.",
        )
    if not _can_edit(item, user):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Đề xuất đã được tiếp nhận xử lý, không sửa / xóa được nữa. Hãy gửi đề xuất mới nếu cần.",
        )
    return item


@router.get("", response_model=DevRequestPageOut)
def list_dev_requests(
    search: str | None = Query(None, description="Tìm theo tiêu đề, mô tả, người gửi"),
    status_filter: Literal["open", "new", "in_progress", "done", "rejected"] | None = Query(
        None, alias="status", description="open = Mới + Đang xử lý (chưa xong)"
    ),
    priority: DevRequestPriority | None = Query(None),
    date_from: date | None = Query(None, description="Gửi từ ngày (gồm cả ngày này)"),
    date_to: date | None = Query(None, description="Gửi đến ngày (gồm cả ngày này)"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sort_by: Literal["created_at", "updated_at", "title", "sender", "priority", "status"] = Query("created_at"),
    order: Literal["asc", "desc"] = Query("desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_admin = is_access_admin(current_user)
    # Join người gửi luôn: dùng cho tìm kiếm và sắp xếp theo "Người gửi"
    query = (
        db.query(DevRequest)
        .outerjoin(User, User.id == DevRequest.created_by_id)
        .outerjoin(Employee, Employee.user_id == User.id)
    )
    if not is_admin:
        query = query.filter(DevRequest.created_by_id == current_user.id)
    if priority is not None:
        query = query.filter(DevRequest.priority == priority)
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Từ ngày phải trước hoặc bằng Đến ngày")
    if date_from:
        query = query.filter(DevRequest.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        query = query.filter(DevRequest.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    if search and search.strip():
        # Mọi từ khóa đều phải xuất hiện (collation MySQL không phân biệt dấu / hoa thường)
        conditions = []
        for word in search.split():
            pattern = "%" + word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            conditions.append(
                or_(
                    DevRequest.title.like(pattern),
                    DevRequest.description.like(pattern),
                    User.username.like(pattern),
                    Employee.full_name.like(pattern),
                )
            )
        query = query.filter(and_(*conditions))

    # Đếm theo trạng thái trước khi lọc trạng thái, để các tab hiện đúng số
    counts = DevRequestCounts()
    for value, count in query.with_entities(DevRequest.status, func.count(DevRequest.id)).group_by(DevRequest.status):
        setattr(counts, value.value, count)
    counts.all = counts.new + counts.in_progress + counts.done + counts.rejected
    counts.open = counts.new + counts.in_progress

    if status_filter == "open":
        query = query.filter(DevRequest.status.in_([DevRequestStatus.NEW, DevRequestStatus.IN_PROGRESS]))
    elif status_filter is not None:
        query = query.filter(DevRequest.status == DevRequestStatus(status_filter))
    total = query.with_entities(func.count(DevRequest.id)).scalar() or 0

    # Thứ tự nghiệp vụ, không theo chữ cái: Thấp < Trung bình < Cao; Mới < Đang xử lý < Đã xử lý
    priority_rank = case(
        (DevRequest.priority == DevRequestPriority.LOW, 1),
        (DevRequest.priority == DevRequestPriority.MEDIUM, 2),
        else_=3,
    )
    status_rank = case(
        (DevRequest.status == DevRequestStatus.NEW, 1),
        (DevRequest.status == DevRequestStatus.IN_PROGRESS, 2),
        (DevRequest.status == DevRequestStatus.DONE, 3),
        else_=4,
    )
    column = {
        "created_at": DevRequest.created_at,
        "updated_at": DevRequest.updated_at,
        "title": DevRequest.title,
        "sender": func.coalesce(Employee.full_name, User.username),
        "priority": priority_rank,
        "status": status_rank,
    }[sort_by]
    direction = (lambda c: c.asc()) if order == "asc" else (lambda c: c.desc())
    # Cùng giá trị thì đề xuất mới gửi lên trước
    order_by = (direction(column), DevRequest.created_at.desc(), DevRequest.id.desc())
    items = (
        query.options(joinedload(DevRequest.created_by).joinedload(User.employee))
        .order_by(*order_by)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return DevRequestPageOut(
        items=[_out(item, current_user) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        counts=counts,
        is_admin=is_admin,
    )


@router.post("", response_model=DevRequestOut, status_code=status.HTTP_201_CREATED)
def create_dev_request(
    payload: DevRequestIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    item = DevRequest(
        title=payload.title,
        description=payload.description,
        priority=payload.priority,
        created_by_id=current_user.id,
    )
    # Người thường luôn tạo ở trạng thái "Mới"
    _apply_status(
        item,
        payload.status if payload.status and is_access_admin(current_user) else DevRequestStatus.NEW,
        payload.reject_reason,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _out(item, current_user)


@router.get("/{request_id}", response_model=DevRequestOut)
def get_dev_request(request_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return _out(_get_visible(db, request_id, current_user), current_user)


@router.put("/{request_id}", response_model=DevRequestOut)
def update_dev_request(
    request_id: int,
    payload: DevRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    item = _get_editable(db, request_id, current_user)
    item.title, item.description, item.priority = payload.title, payload.description, payload.priority
    db.commit()
    db.refresh(item)
    return _out(item, current_user)


@router.put("/{request_id}/status", response_model=DevRequestOut)
def update_dev_request_status(
    request_id: int,
    payload: DevRequestStatusIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Đổi nhanh trạng thái ngay trên danh sách - chỉ System Admin."""
    item = _get_visible(db, request_id, current_user)
    if not is_access_admin(current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Quản trị hệ thống được đổi trạng thái")
    _apply_status(item, payload.status, payload.reject_reason)
    db.commit()
    db.refresh(item)
    return _out(item, current_user)


@router.delete("/{request_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dev_request(request_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    db.delete(_get_editable(db, request_id, current_user))
    db.commit()
