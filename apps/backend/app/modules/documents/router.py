import unicodedata
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import and_, exists, func, or_, select, true, update
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.common import google_drive
from app.common.access import (
    ACCESS_ADMIN_ROLES,
    DOCUMENT_ARCHIVE_KEY,
    DOCUMENT_GROUP_DEFAULT_KEY,
    DOCUMENT_UPLOAD_KEY,
    can_upload_document,
    default_positions,
    can_view_document_archive,
    get_module_access,
    is_access_admin,
    is_module_blocked,
    require_module_access,
    user_can_view,
)
from app.common.deps import get_current_user, require_roles
from app.core.config import settings
from app.db.session import get_db
from app.models.document import (
    DEFAULT_CATEGORY_NAME,
    DocumentCategory,
    DocumentGroup,
    IssuedDocument,
    document_favorites,
    document_views,
    issued_document_positions,
    issued_document_users,
)
from app.models.user import User
from app.modules.access.router import build_access_options, validate_access_rule
from app.modules.access.schemas import AccessOptions, AccessRule
from app.modules.documents import files
from app.modules.documents.schemas import (
    ArchiveInfoOut,
    ArchiveItemOut,
    CategoryDeleteOut,
    DocumentCategoryIn,
    DocumentCategoryOut,
    DocumentBulkAccessIn,
    DocumentBulkDeleteIn,
    DocumentBulkLockIn,
    DocumentBulkResultOut,
    DocumentLockIn,
    DocumentCategoryWithCountOut,
    DocumentGroupIn,
    DocumentGroupOut,
    DocumentShortcutOut,
    DocumentShortcutsOut,
    DocumentUpdateOut,
    IssuedDocumentDetailOut,
    IssuedDocumentOut,
    IssuedDocumentPageOut,
    RestoreIn,
    RestoreOut,
    UploadConfigOut,
)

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
    # Cần join bảng danh mục - xem list_documents
    "category": DocumentCategory.name,
}


# ---------- Phân quyền xem nhóm nghiệp vụ ----------


def can_view_group(group: DocumentGroup, user: User) -> bool:
    """Quy tắc chung ở app/common/access.py (chức danh HOẶC tài khoản; trống = tất cả)."""
    return user_can_view(
        user, (p.id for p in group.allowed_positions), (u.id for u in group.allowed_users), group.is_blocked
    )


def _can_view_origin(group: DocumentGroup | None, user: User) -> bool:
    """Được xem Lưu trữ không có nghĩa là xem được nội dung của nhóm mà mình vốn không có quyền."""
    if group is None:
        return is_access_admin(user)
    return can_view_group(group, user)


# ---------- Phân quyền từng tài liệu (bên trong nhóm) ----------
# Thứ tự: admin -> quyền nhóm -> danh sách riêng của tài liệu (trống = theo nhóm; có chọn = thu hẹp, quy
# tắc chức danh HOẶC tài khoản như mọi chỗ khác). Người upload luôn xem được tài liệu của mình (nếu còn
# xem được nhóm). Khóa tạm thời không ẩn tài liệu, chỉ chặn mở (can_open_document).


def _is_uploader(document: IssuedDocument, user: User) -> bool:
    return document.uploaded_by_id is not None and document.uploaded_by_id == user.id


def can_view_document_rule(document: IssuedDocument, user: User) -> bool:
    """Lớp quyền của riêng tài liệu - người gọi phải kiểm tra quyền nhóm trước."""
    if _is_uploader(document, user):
        return True
    return user_can_view(user, (p.id for p in document.allowed_positions), (u.id for u in document.allowed_users))


def document_visible_clause(user: User):
    """Điều kiện SQL tương đương can_view_document_rule, để lọc / đếm ngay trong DB. Phải sửa cùng lúc
    với hàm trên."""
    if is_access_admin(user):
        return true()
    has_positions = exists().where(issued_document_positions.c.document_id == IssuedDocument.id)
    has_users = exists().where(issued_document_users.c.document_id == IssuedDocument.id)
    conditions = [
        and_(~has_positions, ~has_users),
        IssuedDocument.uploaded_by_id == user.id,
        exists().where(
            issued_document_users.c.document_id == IssuedDocument.id, issued_document_users.c.user_id == user.id
        ),
    ]
    position_id = user.employee.position_id if user.employee else None
    if position_id is not None:
        conditions.append(
            exists().where(
                issued_document_positions.c.document_id == IssuedDocument.id,
                issued_document_positions.c.position_id == position_id,
            )
        )
    return or_(*conditions)


def can_manage_document(document: IssuedDocument, user: User) -> bool:
    """Đổi phân quyền xem / khóa tài liệu: System Admin hoặc người đã upload tài liệu đó."""
    return is_access_admin(user) or _is_uploader(document, user)


def can_open_document(document: IssuedDocument, user: User) -> bool:
    """Tài liệu đang khóa: chỉ người quản lý được nó mới xem trước / tải / chia sẻ."""
    return document.locked_at is None or can_manage_document(document, user)


def _ensure_can_open(document: IssuedDocument, user: User) -> None:
    if not can_open_document(document, user):
        reason = f": {document.lock_reason}" if document.lock_reason else ""
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=f"Tài liệu đang tạm khóa{reason}")


def _can_view_document(db: Session, document: IssuedDocument, user: User) -> bool:
    group = document.group
    in_archive = document.deleted_at is not None or (group is not None and group.deleted_at is not None)
    return (
        _can_view_origin(group, user)
        and can_view_document_rule(document, user)
        and (not in_archive or can_view_document_archive(db, user))
    )


def _get_visible_group(db: Session, group_id: int, user: User) -> DocumentGroup:
    group = db.get(DocumentGroup, group_id)
    # Trả 404 cả khi không có quyền để không lộ sự tồn tại của nhóm bị giới hạn
    if group is None or group.deleted_at is not None or not can_view_group(group, user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")
    return group


def _get_editable_group(db: Session, group_id: int) -> DocumentGroup:
    """Nhóm admin được sửa/xóa/phân quyền - nhóm đang trong Lưu trữ coi như không tồn tại."""
    group = db.get(DocumentGroup, group_id)
    if group is None or group.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")
    return group


def _ensure_unique_name(db: Session, name: str, exclude_id: int | None = None) -> None:
    # So sánh ở Python vì collation của MySQL bỏ qua dấu tiếng Việt ("Kế toán" = "Kê toán")
    for group_id, existing in db.query(DocumentGroup.id, DocumentGroup.name).filter(DocumentGroup.deleted_at.is_(None)):
        if group_id != exclude_id and existing.casefold() == name.casefold():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tên nhóm nghiệp vụ đã tồn tại")


def _new_group_code() -> str:
    return f"NHOM_{uuid.uuid4().hex[:12].upper()}"


def _count_documents(db: Session, group_id: int, user: User) -> int:
    return (
        db.query(func.count(IssuedDocument.id))
        .filter(
            IssuedDocument.group_id == group_id, IssuedDocument.deleted_at.is_(None), document_visible_clause(user)
        )
        .scalar()
        or 0
    )


def _groups_with_count(db: Session, user: User):
    """Query (nhóm, số tài liệu chưa bị xóa riêng lẻ mà người dùng xem được)."""
    return (
        db.query(DocumentGroup, func.count(IssuedDocument.id))
        .outerjoin(
            IssuedDocument,
            and_(
                IssuedDocument.group_id == DocumentGroup.id,
                IssuedDocument.deleted_at.is_(None),
                document_visible_clause(user),
            ),
        )
        .group_by(DocumentGroup.id)
    )


def _group_out(group: DocumentGroup, count: int) -> DocumentGroupOut:
    out = DocumentGroupOut.model_validate(group)
    out.document_count = count
    out.is_restricted = group.is_restricted
    out.is_blocked = group.is_blocked
    return out


# ---------- Danh mục của nhóm ----------


def _name_key(name: str) -> str:
    """Khóa so sánh/sắp xếp tên không phân biệt hoa thường và dấu tiếng Việt."""
    plain = unicodedata.normalize("NFD", name.replace("đ", "d").replace("Đ", "D"))
    return "".join(c for c in plain if unicodedata.category(c) != "Mn").casefold()


def _default_category(db: Session, group: DocumentGroup) -> DocumentCategory:
    """Danh mục "Khác" của nhóm; nhóm tạo trước khi có cơ chế này (vd từ script seed) thì tạo bù."""
    for category in group.categories:
        if category.is_default:
            return category
    category = DocumentCategory(name=DEFAULT_CATEGORY_NAME, is_default=True)
    group.categories.append(category)
    return category


def _category_in_group(db: Session, category: DocumentCategory, group: DocumentGroup) -> DocumentCategory:
    """Danh mục tương ứng ở nhóm đích khi tài liệu chuyển sang nhóm khác (khôi phục/gộp nhóm):
    danh mục cùng tên, chưa có thì tạo để tài liệu giữ nguyên phân loại.

    Không flush (danh mục mới chưa có id): flush giữa chừng sẽ ghi tài liệu đang sửa xuống DB và làm
    cột updated_at (onupdate) bị đổi. Ai cần id thì tự flush."""
    if category.group_id is not None and category.group_id == group.id:
        return category
    if category.is_default:
        return _default_category(db, group)
    key = _name_key(category.name)
    for existing in group.categories:
        if _name_key(existing.name) == key:
            return existing
    copy = DocumentCategory(name=category.name)
    group.categories.append(copy)
    return copy


def _ensure_unique_category_name(group: DocumentGroup, name: str, exclude_id: int | None = None) -> None:
    key = _name_key(name)
    for category in group.categories:
        if category.id != exclude_id and _name_key(category.name) == key:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tên danh mục đã có trong nhóm này")


def _get_group_category(group: DocumentGroup, category_id: int) -> DocumentCategory:
    for category in group.categories:
        if category.id == category_id:
            return category
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy danh mục")


def _move_documents_to_group(db: Session, source: DocumentGroup, target: DocumentGroup) -> None:
    """Chuyển mọi tài liệu của nhóm nguồn (gồm cả tài liệu đã xóa riêng lẻ) sang nhóm đích, đổi danh
    mục sang danh mục tương ứng của nhóm đích. Giữ nguyên ngày sửa đổi (cột có onupdate)."""
    for category in list(source.categories):
        mapped = _category_in_group(db, category, target)
        if mapped.id is None:
            db.flush()
        db.query(IssuedDocument).filter(
            IssuedDocument.group_id == source.id, IssuedDocument.category_id == category.id
        ).update(
            {
                IssuedDocument.group_id: target.id,
                IssuedDocument.category_id: mapped.id,
                IssuedDocument.updated_at: IssuedDocument.updated_at,
            },
            synchronize_session=False,
        )
    # Tài liệu cũ có danh mục không thuộc nhóm (dữ liệu trước khi tách danh mục theo nhóm)
    db.query(IssuedDocument).filter(IssuedDocument.group_id == source.id).update(
        {IssuedDocument.group_id: target.id, IssuedDocument.updated_at: IssuedDocument.updated_at},
        synchronize_session=False,
    )


@router.get("/groups/{group_id}/categories", response_model=list[DocumentCategoryWithCountOut])
def list_group_categories(
    group_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Danh mục của nhóm kèm số tài liệu, "Khác" luôn đứng cuối."""
    group = _get_visible_group(db, group_id, current_user)
    if not any(c.is_default for c in group.categories):
        _default_category(db, group)
        db.commit()
    counts = dict(
        db.query(IssuedDocument.category_id, func.count(IssuedDocument.id))
        .filter(
            IssuedDocument.group_id == group_id,
            IssuedDocument.deleted_at.is_(None),
            document_visible_clause(current_user),
        )
        .group_by(IssuedDocument.category_id)
        .all()
    )
    categories = sorted(group.categories, key=lambda c: (c.is_default, _name_key(c.name)))
    return [
        DocumentCategoryWithCountOut(
            id=c.id, name=c.name, is_default=c.is_default, document_count=counts.get(c.id, 0)
        )
        for c in categories
    ]


@router.post(
    "/groups/{group_id}/categories",
    response_model=DocumentCategoryOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def create_category(group_id: int, payload: DocumentCategoryIn, db: Session = Depends(get_db)):
    group = _get_editable_group(db, group_id)
    _default_category(db, group)  # để tên "Khác" luôn bị coi là trùng
    _ensure_unique_category_name(group, payload.name)
    category = DocumentCategory(name=payload.name)
    group.categories.append(category)
    db.commit()
    return category


@router.put(
    "/groups/{group_id}/categories/{category_id}",
    response_model=DocumentCategoryOut,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def rename_category(group_id: int, category_id: int, payload: DocumentCategoryIn, db: Session = Depends(get_db)):
    group = _get_editable_group(db, group_id)
    category = _get_group_category(group, category_id)
    if category.is_default:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể đổi tên danh mục mặc định")
    _default_category(db, group)
    _ensure_unique_category_name(group, payload.name, exclude_id=category_id)
    category.name = payload.name
    db.commit()
    return category


@router.delete(
    "/groups/{group_id}/categories/{category_id}",
    response_model=CategoryDeleteOut,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def delete_category(group_id: int, category_id: int, db: Session = Depends(get_db)):
    """Xóa danh mục; tài liệu bên trong (gồm cả tài liệu đang trong Lưu trữ) chuyển sang "Khác"."""
    group = _get_editable_group(db, group_id)
    category = _get_group_category(group, category_id)
    if category.is_default:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể xóa danh mục mặc định")
    default = _default_category(db, group)
    if default.id is None:
        db.flush()
    moved = (
        db.query(IssuedDocument)
        .filter(IssuedDocument.category_id == category.id)
        .update(
            # Đổi danh mục không tính là sửa nội dung tài liệu: giữ nguyên ngày sửa đổi
            {IssuedDocument.category_id: default.id, IssuedDocument.updated_at: IssuedDocument.updated_at},
            synchronize_session=False,
        )
    )
    group.categories.remove(category)  # delete-orphan -> xóa dòng danh mục
    db.commit()
    return CategoryDeleteOut(moved_count=moved, default_category_name=default.name)


# ---------- Nhóm nghiệp vụ ----------


@router.get("/groups", response_model=list[DocumentGroupOut])
def list_groups(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Danh sách nhóm nghiệp vụ người dùng được xem, kèm số tài liệu của từng nhóm."""
    rows = (
        _groups_with_count(db, current_user)
        .filter(DocumentGroup.deleted_at.is_(None))
        .order_by(DocumentGroup.sort_order, DocumentGroup.id)
        .all()
    )
    return [_group_out(group, count) for group, count in rows if can_view_group(group, current_user)]


@router.get("/groups/{group_id}", response_model=DocumentGroupOut)
def get_group(group_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    group = _get_visible_group(db, group_id, current_user)
    return _group_out(group, _count_documents(db, group_id, current_user))


@router.post(
    "/groups",
    response_model=DocumentGroupOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def create_group(payload: DocumentGroupIn, db: Session = Depends(get_db)):
    _ensure_unique_name(db, payload.name)
    last_order = db.query(func.max(DocumentGroup.sort_order)).scalar() or 0
    group = DocumentGroup(
        name=payload.name,
        description=payload.description,
        code=_new_group_code(),
        sort_order=last_order + 1,
        categories=[DocumentCategory(name=DEFAULT_CATEGORY_NAME, is_default=True)],
        # Mặc định ban đầu: chỉ System Admin + CEO xem được; admin mở rộng bằng nút Phân quyền
        allowed_positions=default_positions(db, DOCUMENT_GROUP_DEFAULT_KEY),
    )
    db.add(group)
    db.commit()
    return _group_out(group, 0)


@router.put(
    "/groups/{group_id}",
    response_model=DocumentGroupOut,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def update_group(
    group_id: int,
    payload: DocumentGroupIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = _get_editable_group(db, group_id)
    _ensure_unique_name(db, payload.name, exclude_id=group_id)
    group.name = payload.name
    group.description = payload.description
    db.commit()
    return _group_out(group, _count_documents(db, group_id, current_user))


@router.delete(
    "/groups/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def delete_group(group_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Chuyển cả nhóm (kèm tài liệu bên trong) vào Lưu trữ."""
    group = _get_editable_group(db, group_id)
    group.deleted_at = func.now()
    group.deleted_by_id = current_user.id
    db.commit()


@router.get(
    "/group-access-default",
    response_model=AccessRule,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def get_group_access_default(db: Session = Depends(get_db)):
    """Phân quyền mặc định của nhóm nghiệp vụ: dùng khi tạo nhóm và khi bấm "Reset về mặc định"."""
    return AccessRule(position_ids=[p.id for p in default_positions(db, DOCUMENT_GROUP_DEFAULT_KEY)], user_ids=[])


@router.get(
    "/groups/{group_id}/access",
    response_model=AccessRule,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def get_group_access(group_id: int, db: Session = Depends(get_db)):
    group = _get_editable_group(db, group_id)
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
    group = _get_editable_group(db, group_id)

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
    sort_by: Literal["title", "description", "file_name", "status", "updated_at", "category"] = Query("updated_at"),
    sort_dir: Literal["asc", "desc"] = Query("desc"),
    state: Literal["restricted", "locked"] | None = Query(
        None, description="restricted: đang giới hạn người xem; locked: đang khóa tạm thời"
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        db.query(IssuedDocument)
        .options(
            joinedload(IssuedDocument.category),
            joinedload(IssuedDocument.uploaded_by),
            joinedload(IssuedDocument.locked_by),
        )
        .filter(IssuedDocument.deleted_at.is_(None), document_visible_clause(current_user))
    )
    if state == "locked":
        query = query.filter(IssuedDocument.locked_at.is_not(None))
    elif state == "restricted":
        query = query.filter(
            or_(
                exists().where(issued_document_positions.c.document_id == IssuedDocument.id),
                exists().where(issued_document_users.c.document_id == IssuedDocument.id),
            )
        )

    if group_id is not None:
        _get_visible_group(db, group_id, current_user)
        query = query.filter(IssuedDocument.group_id == group_id)
    else:
        # Không chỉ định nhóm -> chỉ trả tài liệu thuộc các nhóm (chưa xóa) người dùng được xem
        active_groups = db.query(DocumentGroup).filter(DocumentGroup.deleted_at.is_(None))
        in_visible_group = IssuedDocument.group_id.in_([g.id for g in active_groups if can_view_group(g, current_user)])
        if is_access_admin(current_user):
            # Admin thấy cả tài liệu cũ chưa gán nhóm
            in_visible_group = or_(in_visible_group, IssuedDocument.group_id.is_(None))
        query = query.filter(in_visible_group)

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
    if sort_by == "category":
        query = query.join(DocumentCategory, IssuedDocument.category_id == DocumentCategory.id)
    # id làm tiêu chí phụ để thứ tự ổn định khi phân trang (nhiều dòng trùng giá trị sắp xếp)
    order = (column.desc(), IssuedDocument.id.desc()) if sort_dir == "desc" else (column.asc(), IssuedDocument.id.asc())
    items = (
        query.order_by(*order)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    favorite_ids = _favorite_ids(db, current_user, [d.id for d in items])
    return IssuedDocumentPageOut(
        items=[_document_out(d, d.id in favorite_ids, current_user) for d in items],
        total=total,
        page=page,
        page_size=page_size,
    )


def require_upload_access(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)) -> User:
    if not can_upload_document(db, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bạn không được phân quyền upload tài liệu")
    return current_user


@router.get("/upload-config", response_model=UploadConfigOut)
def get_upload_config(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return UploadConfigOut(
        can_upload=can_upload_document(db, current_user),
        is_restricted=any(get_module_access(db, DOCUMENT_UPLOAD_KEY)),
        is_blocked=is_module_blocked(db, DOCUMENT_UPLOAD_KEY),
        is_ready=google_drive.is_configured(),
        max_files=settings.DOCUMENT_UPLOAD_MAX_FILES,
        concurrency=settings.DOCUMENT_UPLOAD_CONCURRENCY,
        max_size_mb=settings.DOCUMENT_MAX_SIZE_MB,
        extensions=sorted(files.MIME_TYPES),
    )


@router.post(
    "",
    response_model=IssuedDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
def upload_document(
    file: UploadFile = File(...),
    title: str = Form(..., max_length=255),
    description: str = Form(..., max_length=5000),
    category_id: int = Form(...),
    group_id: int = Form(...),
    upload_key: str = Form(..., min_length=16, max_length=64),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_upload_access),
):
    """Upload 1 tài liệu lên Google Drive rồi lưu thông tin vào DB. Nhiều tài liệu = nhiều request, để
    file này lỗi không ảnh hưởng file khác."""
    title, description = title.strip(), description.strip()
    if not title or not description:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Cần nhập tiêu đề và mô tả")
    file_name, mime_type = files.validate_upload(file)

    def existing() -> IssuedDocument | None:
        return db.query(IssuedDocument).filter(IssuedDocument.upload_key == upload_key).first()

    if document := existing():
        return document
    _get_visible_group(db, group_id, current_user)
    category = db.get(DocumentCategory, category_id)
    if category is None or category.group_id != group_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Danh mục không tồn tại hoặc vừa bị xóa, hãy chọn lại"
        )
    # Trả kết nối DB về pool: upload có thể lâu, giữ kết nối sẽ làm nghẽn các API khác
    db.rollback()

    stored = files.upload_to_drive(file, file_name, mime_type)
    try:
        # Nhóm có thể vừa bị xóa trong lúc file đang tải lên
        _get_visible_group(db, group_id, current_user)
        document = IssuedDocument(
            title=title,
            description=description,
            category_id=category_id,
            group_id=group_id,
            file_name=file_name,
            file_url=stored.link,
            drive_file_id=stored.id,
            file_size=file.size,
            upload_key=upload_key,
            uploaded_by_id=current_user.id,
        )
        db.add(document)
        db.commit()
    except Exception as exc:
        db.rollback()
        # Không lưu được vào DB -> gỡ file vừa lên Drive để không thành file mồ côi
        files.discard_uploaded(stored.id)
        if isinstance(exc, IntegrityError) and (document := existing()):
            return document
        raise
    return document


def _get_active_document(db: Session, document_id: int) -> IssuedDocument:
    """Tài liệu đang hiển thị (không nằm trong Lưu trữ, kể cả theo nhóm)."""
    document = db.get(IssuedDocument, document_id)
    if (
        document is None
        or document.deleted_at is not None
        or (document.group is not None and document.group.deleted_at is not None)
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu")
    return document


@router.put(
    "/{document_id}",
    response_model=DocumentUpdateOut,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def update_document(
    document_id: int,
    title: str = Form(..., max_length=255),
    description: str = Form(..., max_length=5000),
    category_id: int = Form(...),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Sửa tài liệu ngay trên dòng. Có gửi file = thay file: file mới lên Drive trước, lưu DB xong mới
    xóa VĨNH VIỄN file cũ (không qua Lưu trữ / thùng rác Drive)."""
    title, description = title.strip(), description.strip()
    if not title or not description:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Cần nhập tên tài liệu và mô tả")
    document = _get_active_document(db, document_id)
    category = db.get(DocumentCategory, category_id)
    if category is None or category.group_id != document.group_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Danh mục không tồn tại hoặc vừa bị xóa, hãy chọn lại"
        )

    if file is None or not file.filename:
        document.title, document.description, document.category_id = title, description, category_id
        db.commit()
        return DocumentUpdateOut(document=_document_out(document, False, current_user))

    file_name, mime_type = files.validate_upload(file)
    # Trả kết nối DB về pool trong lúc đẩy file lên Drive (có thể lâu)
    db.rollback()
    stored = files.upload_to_drive(file, file_name, mime_type)
    try:
        # Tài liệu / danh mục có thể vừa bị xóa trong lúc file đang tải lên
        document = _get_active_document(db, document_id)
        category = db.get(DocumentCategory, category_id)
        if category is None or category.group_id != document.group_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Danh mục không tồn tại hoặc vừa bị xóa, hãy chọn lại"
            )
        old_drive_id, old_name = document.drive_file_id, document.file_name
        old_preview_id = document.preview_drive_file_id
        document.preview_drive_file_id = None  # bản xem trước là của file cũ
        document.title, document.description, document.category_id = title, description, category_id
        document.file_name, document.file_url, document.drive_file_id = file_name, stored.link, stored.id
        document.file_size = file.size
        db.commit()
    except Exception:
        db.rollback()
        # Không lưu được -> gỡ file vừa lên, tài liệu giữ nguyên file cũ
        files.discard_uploaded(stored.id)
        raise

    warning = None
    try:
        files.delete_stored(old_drive_id, old_preview_id)
    except google_drive.DriveError:
        files.logger.exception("Không xóa được file cũ sau khi thay file: %s", old_drive_id)
        warning = f'Đã thay file, nhưng chưa xóa được file cũ "{old_name}" trên Google Drive. Cần xóa tay.'
    return DocumentUpdateOut(document=_document_out(document, False, current_user), warning=warning)


@router.get("/{document_id}/download")
def download_document(
    document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Tải file qua backend để kiểm tra đúng quyền xem nhóm / Lưu trữ."""
    document = db.get(IssuedDocument, document_id)
    if document is None or not _can_view_document(db, document, current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu")
    _ensure_can_open(document, current_user)
    drive_file_id, file_name = document.drive_file_id, document.file_name
    _record_view(db, document, current_user)  # commit luôn -> trả kết nối DB trước khi truyền file
    return files.download_response(drive_file_id, file_name)


@router.get("/{document_id}/preview")
def preview_document(
    document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Xem trước trong trình duyệt: PDF/ảnh trả file gốc, Word/Excel/PowerPoint trả bản PDF do Drive
    chuyển đổi (lần đầu mất vài giây, sau đó lấy bản đã lưu). Cùng quy tắc quyền với tải về."""
    document = db.get(IssuedDocument, document_id)
    if document is None or not _can_view_document(db, document, current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu")
    _ensure_can_open(document, current_user)
    _record_view(db, document, current_user)  # commit -> không giữ kết nối DB trong lúc chuyển đổi / truyền file
    return files.serve_preview(db, IssuedDocument, document_id)


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def delete_document(
    document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Chuyển 1 tài liệu vào Lưu trữ."""
    _archive_document(_get_active_document(db, document_id), current_user)
    db.commit()


def _archive_document(document: IssuedDocument, user: User) -> None:
    document.deleted_at = func.now()
    document.deleted_by_id = user.id
    # Giữ nguyên ngày sửa đổi (cột có onupdate): xóa không phải là sửa nội dung tài liệu
    document.updated_at = IssuedDocument.updated_at


@router.post(
    "/bulk-delete",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def bulk_delete_documents(
    payload: DocumentBulkDeleteIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Chuyển nhiều tài liệu vào Lưu trữ trong 1 giao dịch: 1 tài liệu không còn -> không xóa tài liệu nào."""
    for document_id in dict.fromkeys(payload.document_ids):
        _archive_document(_get_active_document(db, document_id), current_user)
    db.commit()


# ---------- Lưu trữ (thùng rác) ----------
# Xem: admin + người được phân quyền (mặc định chỉ admin). Khôi phục / xóa vĩnh viễn: chỉ admin.


def _user_label(user: User | None) -> str | None:
    if user is None:
        return None
    return user.employee.full_name if user.employee else user.username


def require_archive_access(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)) -> User:
    if not can_view_document_archive(db, current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")
    return current_user


def _get_archived_group(db: Session, group_id: int, user: User) -> DocumentGroup:
    group = db.get(DocumentGroup, group_id)
    if (
        group is None
        or group.deleted_at is None
        or group.purged_at is not None
        or not can_view_group(group, user)
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy thư mục trong Lưu trữ")
    return group


def _get_archived_document(db: Session, document_id: int) -> IssuedDocument:
    document = db.get(IssuedDocument, document_id)
    if document is None or document.deleted_at is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu trong Lưu trữ")
    return document


def _drop_group_if_unused(db: Session, group: DocumentGroup | None) -> None:
    """Xóa hẳn dòng nhóm đã xóa vĩnh viễn khi không còn tài liệu nào trong Lưu trữ trỏ về."""
    if group is None or group.purged_at is None:
        return
    db.flush()
    if not db.query(IssuedDocument.id).filter(IssuedDocument.group_id == group.id).first():
        db.expire(group)
        db.delete(group)


def _archive_items(db: Session, user: User) -> list[ArchiveItemOut]:
    """Nhóm bị xóa (thư mục) và tài liệu bị xóa riêng lẻ, mới xóa đứng trước."""
    items = [
        ArchiveItemOut(
            kind="group",
            id=group.id,
            name=group.name,
            description=group.description,
            document_count=count,
            deleted_at=group.deleted_at,
            deleted_by=_user_label(group.deleted_by),
        )
        for group, count in _groups_with_count(db, user).filter(
            DocumentGroup.deleted_at.is_not(None), DocumentGroup.purged_at.is_(None)
        )
        if can_view_group(group, user)
    ]
    documents = (
        db.query(IssuedDocument)
        .options(joinedload(IssuedDocument.group), joinedload(IssuedDocument.deleted_by))
        .filter(IssuedDocument.deleted_at.is_not(None))
    )
    items += [
        ArchiveItemOut(
            kind="document",
            id=doc.id,
            name=doc.title,
            description=doc.description,
            file_name=doc.file_name,
            file_size=doc.file_size,
            origin_group_name=doc.group.name if doc.group else None,
            origin_group_deleted=doc.group is not None and doc.group.deleted_at is not None,
            deleted_at=doc.deleted_at,
            deleted_by=_user_label(doc.deleted_by),
        )
        for doc in documents
        if _can_view_origin(doc.group, user) and can_view_document_rule(doc, user)
    ]
    return sorted(items, key=lambda item: item.deleted_at, reverse=True)


@router.get("/archive", response_model=list[ArchiveItemOut])
def list_archive(db: Session = Depends(get_db), current_user: User = Depends(require_archive_access)):
    return _archive_items(db, current_user)


@router.get("/archive/info", response_model=ArchiveInfoOut | None)
def get_archive_info(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """null khi người dùng không được xem Lưu trữ (thẻ không hiện)."""
    if not can_view_document_archive(db, current_user):
        return None
    return ArchiveInfoOut(
        item_count=len(_archive_items(db, current_user)),
        is_restricted=any(get_module_access(db, DOCUMENT_ARCHIVE_KEY)),
        is_blocked=is_module_blocked(db, DOCUMENT_ARCHIVE_KEY),
    )


@router.get("/archive/groups/{group_id}/documents", response_model=list[IssuedDocumentOut])
def list_archived_group_documents(
    group_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_archive_access)
):
    """Tài liệu nằm trong 1 thư mục đã xóa (không gồm tài liệu bị xóa riêng lẻ trước đó)."""
    _get_archived_group(db, group_id, current_user)
    documents = (
        db.query(IssuedDocument)
        .options(joinedload(IssuedDocument.category))
        .filter(
            IssuedDocument.group_id == group_id,
            IssuedDocument.deleted_at.is_(None),
            document_visible_clause(current_user),
        )
        .order_by(IssuedDocument.title)
        .all()
    )
    return [_document_out(d, False, current_user) for d in documents]


def _name_for_restore(db: Session, name: str, new_name: str | None) -> str:
    """Tên nhóm sau khôi phục; trùng tên nhóm đang dùng thì 409 kèm thông tin để giao diện hỏi cách xử lý."""
    if new_name is not None:
        _ensure_unique_name(db, new_name)
        return new_name
    for group_id, existing in db.query(DocumentGroup.id, DocumentGroup.name).filter(DocumentGroup.deleted_at.is_(None)):
        if existing.casefold() == name.casefold():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "group_name_conflict", "group_id": group_id, "group_name": existing},
            )
    return name


@router.post(
    "/archive/groups/{group_id}/restore",
    response_model=RestoreOut,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def restore_group(
    group_id: int,
    payload: RestoreIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Đưa nhóm về chỗ cũ (thứ tự, phân quyền, tài liệu bên trong giữ nguyên), hoặc gộp vào nhóm khác."""
    group = _get_archived_group(db, group_id, current_user)

    if payload.merge_into_group_id is not None:
        target = _get_editable_group(db, payload.merge_into_group_id)
        # Gồm cả tài liệu đã bị xóa riêng lẻ: chúng vẫn ở Lưu trữ, nhưng vị trí gốc giờ là nhóm đích
        _move_documents_to_group(db, group, target)
        db.delete(group)
    else:
        target = group
        group.name = _name_for_restore(db, group.name, payload.new_group_name)
        group.deleted_at = None
        group.deleted_by_id = None
    db.commit()
    return RestoreOut(group_name=target.name)


@router.post(
    "/archive/documents/{document_id}/restore",
    response_model=RestoreOut,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def restore_document(document_id: int, payload: RestoreIn, db: Session = Depends(get_db)):
    """Đưa tài liệu về nhóm cũ. Nhóm cũ cũng đã xóa -> tạo nhóm mới cùng tên chỉ chứa tài liệu này;
    thư mục cũ và các tài liệu khác của nó vẫn nằm trong Lưu trữ."""
    document = _get_archived_document(db, document_id)

    old_group = document.group
    if old_group is not None and old_group.deleted_at is not None:
        if payload.merge_into_group_id is not None:
            document.group = _get_editable_group(db, payload.merge_into_group_id)
        else:
            # Gán nhóm mới vào tài liệu sau khi tạo xong (bước kiểm tra tên có truy vấn DB)
            new_group = DocumentGroup(
                name=_name_for_restore(db, old_group.name, payload.new_group_name),
                description=old_group.description,
                code=_new_group_code(),
                sort_order=old_group.sort_order,
                # Chép phân quyền cũ để tài liệu bị giới hạn không thành ai cũng xem được
                is_blocked=old_group.is_blocked,
                allowed_positions=list(old_group.allowed_positions),
                allowed_users=list(old_group.allowed_users),
                categories=[DocumentCategory(name=DEFAULT_CATEGORY_NAME, is_default=True)],
            )
            document.group = new_group
        # Không autoflush khi nạp danh mục của nhóm đích, để updated_at của tài liệu không bị đổi
        with db.no_autoflush:
            document.category = _category_in_group(db, document.category, document.group)
    document.deleted_at = None
    document.deleted_by_id = None
    # Giữ nguyên ngày sửa đổi (cột có onupdate)
    document.updated_at = IssuedDocument.updated_at
    if document.group is not old_group:
        _drop_group_if_unused(db, old_group)
    db.commit()
    return RestoreOut(group_name=document.group.name if document.group else None)


@router.delete(
    "/archive/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def purge_document(document_id: int, db: Session = Depends(get_db)):
    """Xóa vĩnh viễn 1 tài liệu: xóa file thật trước, xong mới xóa thông tin trong DB (lỗi thì bấm lại được)."""
    document = _get_archived_document(db, document_id)
    try:
        files.delete_stored(document.drive_file_id, document.preview_drive_file_id)
    except google_drive.DriveError as exc:
        raise files.http_error(exc) from exc
    group = document.group
    db.delete(document)
    _drop_group_if_unused(db, group)
    db.commit()


@router.delete(
    "/archive/groups/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))],
)
def purge_group(group_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Xóa vĩnh viễn thư mục và mọi tài liệu bên trong. Tài liệu bị xóa riêng lẻ trước đó là mục độc lập
    trong Lưu trữ nên không bị ảnh hưởng."""
    group = _get_archived_group(db, group_id, current_user)
    rows = (
        db.query(
            IssuedDocument.id,
            IssuedDocument.drive_file_id,
            IssuedDocument.file_url,
            IssuedDocument.preview_drive_file_id,
        )
        .filter(IssuedDocument.group_id == group_id, IssuedDocument.deleted_at.is_(None))
        .all()
    )
    deleted = 0
    # Xóa theo lô và lưu ngay sau mỗi lô: lỗi giữa chừng thì phần đã xóa không phải làm lại
    for start in range(0, len(rows), files.DELETE_BATCH_SIZE):
        done_ids, error = files.delete_many(rows[start : start + files.DELETE_BATCH_SIZE])
        db.query(IssuedDocument).filter(IssuedDocument.id.in_(done_ids)).delete(synchronize_session=False)
        db.commit()
        deleted += len(done_ids)
        if error is not None:
            raise files.http_error(
                error, f"Đã xóa {deleted}/{len(rows)} tài liệu thì gặp lỗi: {error} Bấm xóa lại để tiếp tục."
            )
    group.purged_at = func.now()
    db.flush()
    db.refresh(group)
    _drop_group_if_unused(db, group)
    db.commit()


# ---------- Ghim, xem gần đây, link chia sẻ nội bộ ----------
# Đặt cuối file: GET /{document_id} phải đăng ký sau mọi đường dẫn cố định (/groups, /archive...).

# Số tài liệu tối đa ở mục "Xem gần đây" (mới xem nhất đứng trước)
RECENT_LIMIT = 5
FAVORITE_LIMIT = 50


def _document_out(document: IssuedDocument, is_favorite: bool, user: User) -> IssuedDocumentOut:
    return IssuedDocumentOut.model_validate(document).model_copy(
        update={
            "is_favorite": is_favorite,
            "locked_by_name": _user_label(document.locked_by),
            "uploaded_by_name": _user_label(document.uploaded_by),
            "can_manage": can_manage_document(document, user),
            "can_open": can_open_document(document, user),
        }
    )


def _favorite_ids(db: Session, user: User, document_ids: list[int]) -> set[int]:
    if not document_ids:
        return set()
    rows = db.execute(
        select(document_favorites.c.document_id).where(
            document_favorites.c.user_id == user.id, document_favorites.c.document_id.in_(document_ids)
        )
    )
    return {row.document_id for row in rows}


def _is_visible_active(document: IssuedDocument, user: User) -> bool:
    """Tài liệu đang hiển thị (không ở Lưu trữ) và người dùng xem được nhóm chứa nó."""
    group = document.group
    if document.deleted_at is not None or (group is not None and group.deleted_at is not None):
        return False
    return _can_view_origin(group, user) and can_view_document_rule(document, user)


def _get_visible_active_document(db: Session, document_id: int, user: User) -> IssuedDocument:
    document = db.get(IssuedDocument, document_id)
    # 404 cả khi không có quyền: không lộ sự tồn tại của tài liệu
    if document is None or not _is_visible_active(document, user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu")
    return document


def _record_view(db: Session, document: IssuedDocument, user: User) -> None:
    """Ghi lần xem gần nhất (cho mục Xem gần đây) rồi commit. Bỏ qua tài liệu trong Lưu trữ."""
    if _is_visible_active(document, user):
        stmt = mysql_insert(document_views).values(user_id=user.id, document_id=document.id, viewed_at=func.now())
        db.execute(stmt.on_duplicate_key_update(viewed_at=func.now()))
    db.commit()


def _shortcuts(db: Session, user: User, table, time_column, limit: int) -> list[DocumentShortcutOut]:
    rows = (
        db.query(IssuedDocument, time_column)
        .join(table, table.c.document_id == IssuedDocument.id)
        .options(joinedload(IssuedDocument.group))
        .filter(table.c.user_id == user.id, IssuedDocument.deleted_at.is_(None))
        .order_by(time_column.desc())
        .all()
    )
    visible = [(doc, at) for doc, at in rows if _is_visible_active(doc, user)][:limit]
    favorite_ids = _favorite_ids(db, user, [doc.id for doc, _ in visible])
    return [
        DocumentShortcutOut(
            id=doc.id,
            title=doc.title,
            file_name=doc.file_name,
            file_size=doc.file_size,
            group_id=doc.group_id,
            group_name=doc.group.name if doc.group else None,
            is_favorite=doc.id in favorite_ids,
            is_locked=doc.locked_at is not None,
            lock_reason=doc.lock_reason,
            can_open=can_open_document(doc, user),
            at=at,
        )
        for doc, at in visible
    ]


@router.get("/shortcuts", response_model=DocumentShortcutsOut)
def get_shortcuts(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Tài liệu đã ghim (mới ghim trước) và xem gần đây của người đang đăng nhập."""
    return DocumentShortcutsOut(
        favorites=_shortcuts(db, current_user, document_favorites, document_favorites.c.created_at, FAVORITE_LIMIT),
        recent=_shortcuts(db, current_user, document_views, document_views.c.viewed_at, RECENT_LIMIT),
    )


@router.put("/{document_id}/favorite", status_code=status.HTTP_204_NO_CONTENT)
def add_favorite(document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _get_visible_active_document(db, document_id, current_user)
    stmt = mysql_insert(document_favorites).values(user_id=current_user.id, document_id=document_id)
    db.execute(stmt.prefix_with("IGNORE"))  # đã ghim rồi thì thôi
    db.commit()


@router.delete("/{document_id}/favorite", status_code=status.HTTP_204_NO_CONTENT)
def remove_favorite(document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    db.execute(
        document_favorites.delete().where(
            document_favorites.c.user_id == current_user.id, document_favorites.c.document_id == document_id
        )
    )
    db.commit()


# ---------- Phân quyền xem & khóa từng tài liệu ----------
# Chỉ System Admin và người upload tài liệu đó. Thao tác hàng loạt kiểm tra quyền TỪNG tài liệu: tài liệu
# không có quyền / không tồn tại thì bỏ qua và đếm vào "skipped" (không báo lỗi để không lộ sự tồn tại).

NOT_MANAGER = HTTPException(
    status_code=status.HTTP_403_FORBIDDEN,
    detail="Chỉ người upload tài liệu hoặc Quản trị hệ thống được đổi phân quyền / khóa tài liệu",
)


def _get_manageable_document(db: Session, document_id: int, user: User) -> IssuedDocument:
    document = _get_visible_active_document(db, document_id, user)
    if not can_manage_document(document, user):
        raise NOT_MANAGER
    return document


def _manageable_documents(db: Session, document_ids: list[int], user: User) -> tuple[list[IssuedDocument], int]:
    documents: list[IssuedDocument] = []
    skipped = 0
    for document_id in dict.fromkeys(document_ids):
        document = db.get(IssuedDocument, document_id)
        if document is None or not _is_visible_active(document, user) or not can_manage_document(document, user):
            skipped += 1
        else:
            documents.append(document)
    if skipped:
        files.logger.warning(
            "Thao tác hàng loạt trên %s tài liệu: bỏ qua %s tài liệu không tồn tại hoặc không đủ quyền quản lý",
            len(documents) + skipped,
            skipped,
        )
    return documents, skipped


def _lock(document: IssuedDocument, reason: str, user: User) -> None:
    document.locked_at = func.now()
    document.locked_by_id = user.id
    document.lock_reason = reason
    # Khóa / mở khóa không phải sửa nội dung: giữ nguyên ngày sửa đổi (cột có onupdate)
    document.updated_at = IssuedDocument.updated_at


def _unlock(document: IssuedDocument) -> None:
    document.locked_at = None
    document.locked_by_id = None
    document.lock_reason = None
    document.updated_at = IssuedDocument.updated_at


@router.get("/access-options", response_model=AccessOptions)
def get_document_access_options(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Chức danh + tài khoản cho popup phân quyền tài liệu: mở cho admin và người được upload (người upload
    tự phân quyền tài liệu của mình)."""
    if not is_access_admin(current_user) and not can_upload_document(db, current_user):
        raise NOT_MANAGER
    return build_access_options(db)


@router.post("/bulk-access", response_model=DocumentBulkResultOut)
def bulk_update_document_access(
    payload: DocumentBulkAccessIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    positions, users = validate_access_rule(
        db, AccessRule(position_ids=payload.position_ids, user_ids=payload.user_ids)
    )
    documents, skipped = _manageable_documents(db, payload.document_ids, current_user)
    for document in documents:
        if payload.mode == "add":
            document.allowed_positions = list({p.id: p for p in [*document.allowed_positions, *positions]}.values())
            document.allowed_users = list({u.id: u for u in [*document.allowed_users, *users]}.values())
        else:
            document.allowed_positions = list(positions)
            document.allowed_users = list(users)
    db.commit()
    return DocumentBulkResultOut(updated=len(documents), skipped=skipped)


@router.post("/bulk-lock", response_model=DocumentBulkResultOut)
def bulk_lock_documents(
    payload: DocumentBulkLockIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    documents, skipped = _manageable_documents(db, payload.document_ids, current_user)
    for document in documents:
        _lock(document, payload.reason, current_user)
    db.commit()
    return DocumentBulkResultOut(updated=len(documents), skipped=skipped)


@router.post("/bulk-unlock", response_model=DocumentBulkResultOut)
def bulk_unlock_documents(
    payload: DocumentBulkDeleteIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    documents, skipped = _manageable_documents(db, payload.document_ids, current_user)
    for document in documents:
        _unlock(document)
    db.commit()
    return DocumentBulkResultOut(updated=len(documents), skipped=skipped)


@router.get("/{document_id}/access", response_model=AccessRule)
def get_document_access(
    document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    document = _get_manageable_document(db, document_id, current_user)
    return AccessRule(
        position_ids=[p.id for p in document.allowed_positions], user_ids=[u.id for u in document.allowed_users]
    )


@router.put("/{document_id}/access", response_model=AccessRule)
def update_document_access(
    document_id: int,
    payload: AccessRule,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ghi đè danh sách xem riêng của tài liệu. 2 danh sách rỗng = theo nhóm. Không có "Chặn tất cả" ở cấp
    tài liệu - muốn tạm ngưng thì dùng Khóa."""
    if payload.is_blocked:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tài liệu không hỗ trợ chặn tất cả, hãy dùng Khóa")
    document = _get_manageable_document(db, document_id, current_user)
    positions, users = validate_access_rule(db, payload)
    document.allowed_positions = positions
    document.allowed_users = users
    db.commit()
    return AccessRule(position_ids=[p.id for p in positions], user_ids=[u.id for u in users])


@router.put("/{document_id}/lock", response_model=IssuedDocumentOut)
def lock_document(
    document_id: int,
    payload: DocumentLockIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    document = _get_manageable_document(db, document_id, current_user)
    _lock(document, payload.reason, current_user)
    db.commit()
    db.refresh(document)
    return _document_out(document, False, current_user)


@router.delete("/{document_id}/lock", response_model=IssuedDocumentOut)
def unlock_document(document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    document = _get_manageable_document(db, document_id, current_user)
    _unlock(document)
    db.commit()
    db.refresh(document)
    return _document_out(document, False, current_user)


@router.get("/{document_id}", response_model=IssuedDocumentDetailOut)
def get_document(document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """1 tài liệu, cho trang mở từ link chia sẻ nội bộ - vẫn kiểm tra quyền xem như mọi chỗ khác."""
    document = _get_visible_active_document(db, document_id, current_user)
    return IssuedDocumentDetailOut(
        **_document_out(document, bool(_favorite_ids(db, current_user, [document.id])), current_user).model_dump(),
        group_name=document.group.name if document.group else None,
    )
