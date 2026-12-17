from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session, joinedload

from app.common.access import ACCESS_ADMIN_ROLES, is_access_admin, require_module_access, user_can_view
from app.common.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.document import DocumentCategory, DocumentGroup, IssuedDocument
from app.models.user import User
from app.modules.access.router import validate_access_rule
from app.modules.access.schemas import AccessRule
from app.modules.documents.schemas import DocumentCategoryOut, DocumentGroupOut, IssuedDocumentPageOut

# Cả phân hệ bị chặn nếu người dùng không được phân quyền chức năng chính "documents"
router = APIRouter(
    prefix="/documents",
    tags=["documents"],
    dependencies=[Depends(get_current_user), Depends(require_module_access("documents"))],
)

SORTABLE_FIELDS = {
    "title": IssuedDocument.title,
    "description": IssuedDocument.description,
    "file_name": IssuedDocument.file_name,
    # Cột ENUM của MySQL sắp theo thứ tự khai báo: NEW trước APPROVED
    "status": IssuedDocument.status,
    "updated_at": IssuedDocument.updated_at,
}


# ---------- Phân quyền xem nhóm nghiệp vụ ----------


def can_view_group(group: DocumentGroup, user: User) -> bool:
    """Quy tắc chung ở app/common/access.py (chức danh HOẶC tài khoản; trống = tất cả)."""
    return user_can_view(
        user, (p.id for p in group.allowed_positions), (u.id for u in group.allowed_users), group.is_blocked
    )


def _get_visible_group(db: Session, group_id: int, user: User) -> DocumentGroup:
    group = db.get(DocumentGroup, group_id)
    # Trả 404 cả khi không có quyền để không lộ sự tồn tại của nhóm bị giới hạn
    if group is None or not can_view_group(group, user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")
    return group


def _group_out(group: DocumentGroup, count: int) -> DocumentGroupOut:
    out = DocumentGroupOut.model_validate(group)
    out.document_count = count
    out.is_restricted = group.is_restricted
    out.is_blocked = group.is_blocked
    return out


# ---------- Danh mục / nhóm nghiệp vụ ----------


@router.get("/categories", response_model=list[DocumentCategoryOut])
def list_categories(db: Session = Depends(get_db)):
    return db.query(DocumentCategory).order_by(DocumentCategory.name).all()


@router.get("/groups", response_model=list[DocumentGroupOut])
def list_groups(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Danh sách nhóm nghiệp vụ người dùng được xem, kèm số tài liệu của từng nhóm."""
    rows = (
        db.query(DocumentGroup, func.count(IssuedDocument.id))
        .outerjoin(IssuedDocument, IssuedDocument.group_id == DocumentGroup.id)
        .group_by(DocumentGroup.id)
        .order_by(DocumentGroup.sort_order, DocumentGroup.id)
        .all()
    )
    return [_group_out(group, count) for group, count in rows if can_view_group(group, current_user)]


@router.get("/groups/{group_id}", response_model=DocumentGroupOut)
def get_group(group_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    group = _get_visible_group(db, group_id, current_user)
    count = db.query(func.count(IssuedDocument.id)).filter(IssuedDocument.group_id == group_id).scalar() or 0
    return _group_out(group, count)


@router.get(
    "/groups/{group_id}/access",
    response_model=AccessRule,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def get_group_access(group_id: int, db: Session = Depends(get_db)):
    group = db.get(DocumentGroup, group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")
    return AccessRule(
        position_ids=[p.id for p in group.allowed_positions],
        user_ids=[u.id for u in group.allowed_users],
        is_blocked=group.is_blocked,
    )


@router.put(
    "/groups/{group_id}/access",
    response_model=AccessRule,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def update_group_access(group_id: int, payload: AccessRule, db: Session = Depends(get_db)):
    """Ghi đè phân quyền. Gửi 2 danh sách rỗng = reset về mặc định (tất cả được xem)."""
    group = db.get(DocumentGroup, group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")

    positions, users = validate_access_rule(db, payload)
    group.allowed_positions = positions
    group.allowed_users = users
    group.is_blocked = payload.is_blocked
    db.commit()
    return AccessRule(
        position_ids=[p.id for p in positions], user_ids=[u.id for u in users], is_blocked=group.is_blocked
    )


# ---------- Tài liệu ----------


@router.get("", response_model=IssuedDocumentPageOut)
def list_documents(
    search: str | None = Query(None, description="Tìm gần đúng theo tên tài liệu hoặc tên file"),
    group_id: int | None = Query(None, description="Nhóm nghiệp vụ"),
    category_id: int | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sort_by: Literal["title", "description", "file_name", "status", "updated_at"] = Query("updated_at"),
    sort_dir: Literal["asc", "desc"] = Query("desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(IssuedDocument).options(joinedload(IssuedDocument.category))

    if group_id is not None:
        _get_visible_group(db, group_id, current_user)
        query = query.filter(IssuedDocument.group_id == group_id)
    elif not is_access_admin(current_user):
        # Không chỉ định nhóm -> chỉ trả tài liệu thuộc các nhóm người dùng được xem
        visible_ids = [g.id for g in db.query(DocumentGroup).all() if can_view_group(g, current_user)]
        query = query.filter(IssuedDocument.group_id.in_(visible_ids))

    if category_id is not None:
        query = query.filter(IssuedDocument.category_id == category_id)

    if search and search.strip():
        # Tìm gần đúng: tách từ khóa thành từng từ, tài liệu khớp khi MỌI từ đều xuất hiện
        # (theo thứ tự bất kỳ) trong tên tài liệu hoặc tên file. Collation utf8mb4_0900_ai_ci
        # của MySQL 8 không phân biệt hoa/thường và dấu tiếng Việt, nên "noi quy" khớp "Nội quy".
        conditions = []
        for word in search.split():
            escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            pattern = f"%{escaped}%"
            conditions.append(
                or_(IssuedDocument.title.like(pattern), IssuedDocument.file_name.like(pattern))
            )
        query = query.filter(and_(*conditions))

    total = query.order_by(None).with_entities(func.count(IssuedDocument.id)).scalar() or 0
    column = SORTABLE_FIELDS[sort_by]
    # id làm tiêu chí phụ để thứ tự ổn định khi phân trang (nhiều dòng trùng giá trị sắp xếp)
    order = (column.desc(), IssuedDocument.id.desc()) if sort_dir == "desc" else (column.asc(), IssuedDocument.id.asc())
    items = (
        query.order_by(*order)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return IssuedDocumentPageOut(items=items, total=total, page=page, page_size=page_size)
