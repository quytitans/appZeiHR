from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session, joinedload

from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.document import DocumentCategory, DocumentGroup, IssuedDocument
from app.modules.documents.schemas import DocumentCategoryOut, DocumentGroupOut, IssuedDocumentPageOut

router = APIRouter(prefix="/documents", tags=["documents"], dependencies=[Depends(get_current_user)])

SORTABLE_FIELDS = {
    "title": IssuedDocument.title,
    "description": IssuedDocument.description,
    "file_name": IssuedDocument.file_name,
    # Cột ENUM của MySQL sắp theo thứ tự khai báo: NEW trước APPROVED
    "status": IssuedDocument.status,
    "updated_at": IssuedDocument.updated_at,
}


@router.get("/categories", response_model=list[DocumentCategoryOut])
def list_categories(db: Session = Depends(get_db)):
    return db.query(DocumentCategory).order_by(DocumentCategory.name).all()


def _group_out(group: DocumentGroup, count: int) -> DocumentGroupOut:
    out = DocumentGroupOut.model_validate(group)
    out.document_count = count
    return out


@router.get("/groups", response_model=list[DocumentGroupOut])
def list_groups(db: Session = Depends(get_db)):
    """Danh sách nhóm nghiệp vụ kèm số tài liệu của từng nhóm."""
    rows = (
        db.query(DocumentGroup, func.count(IssuedDocument.id))
        .outerjoin(IssuedDocument, IssuedDocument.group_id == DocumentGroup.id)
        .group_by(DocumentGroup.id)
        .order_by(DocumentGroup.sort_order, DocumentGroup.id)
        .all()
    )
    return [_group_out(group, count) for group, count in rows]


@router.get("/groups/{group_id}", response_model=DocumentGroupOut)
def get_group(group_id: int, db: Session = Depends(get_db)):
    group = db.get(DocumentGroup, group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhóm nghiệp vụ")
    count = db.query(func.count(IssuedDocument.id)).filter(IssuedDocument.group_id == group_id).scalar() or 0
    return _group_out(group, count)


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
):
    query = db.query(IssuedDocument).options(joinedload(IssuedDocument.category))

    if group_id is not None:
        query = query.filter(IssuedDocument.group_id == group_id)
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
