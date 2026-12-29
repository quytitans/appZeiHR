import re
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common import excel, system_log
from app.common.access import require_module_manage
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.system_log import LogLevel, LogSource
from app.models.training import (
    QUESTION_CODE_PREFIX,
    Exam,
    Question,
    QuestionCategory,
    QuestionDifficulty,
    QuestionType,
)
from app.models.user import User
from app.modules.training import bulk, service
from app.modules.training.schemas import (
    BulkIdsIn,
    BulkResultOut,
    BulkSkipOut,
    QuestionBulkUpdateIn,
    QuestionCategoryDeleteOut,
    QuestionCategoryIn,
    QuestionCategoryOut,
    QuestionCategoryWithCountOut,
    QuestionImportPreview,
    QuestionImportResult,
    QuestionIn,
    QuestionOut,
    QuestionPage,
)

# Ngân hàng câu hỏi: chỉ người quản lý Đào tạo nội bộ (nút Phân quyền ở trang chủ), kể cả đọc - câu hỏi có sẵn đáp án
router = APIRouter(
    prefix="/training",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training"))],
)

DUPLICATE_QUESTION = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Câu hỏi này đã có trong ngân hàng")
DUPLICATE_CATEGORY = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tên danh mục đã có")


def _commit(db: Session, conflict: HTTPException) -> None:
    """Ràng buộc duy nhất ở DB là chốt chặn cuối khi 2 người cùng ghi."""
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise conflict from exc


# ---------- Danh mục ----------


def _get_category(db: Session, category_id: int) -> QuestionCategory:
    category = db.get(QuestionCategory, category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy danh mục")
    return category


def _check_category_name(db: Session, name: str, exclude_id: int | None = None) -> None:
    key = excel.text_key(name)
    if not key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tên danh mục phải có chữ hoặc số")
    if any(c.id != exclude_id and excel.text_key(c.name) == key for c in db.query(QuestionCategory)):
        raise DUPLICATE_CATEGORY


@router.get("/question-categories", response_model=list[QuestionCategoryWithCountOut])
def list_categories(db: Session = Depends(get_db)):
    """Danh mục kèm số câu hỏi (tổng, trắc nghiệm theo độ khó, tự luận), "Khác" luôn đứng cuối."""
    counts: dict[int, dict[QuestionDifficulty, int]] = {}
    essays: dict[int, int] = {}
    is_essay = Question.type == QuestionType.ESSAY
    for category_id, difficulty, essay, count in db.query(
        Question.category_id, Question.difficulty, is_essay, func.count(Question.id)
    ).group_by(Question.category_id, Question.difficulty, is_essay):
        if essay:
            essays[category_id] = essays.get(category_id, 0) + count
        else:
            counts.setdefault(category_id, dict.fromkeys(QuestionDifficulty, 0))[difficulty] = count
    empty = dict.fromkeys(QuestionDifficulty, 0)
    categories = db.query(QuestionCategory).order_by(QuestionCategory.is_default, QuestionCategory.name).all()
    return [
        QuestionCategoryWithCountOut(
            id=c.id,
            name=c.name,
            is_default=c.is_default,
            question_count=sum(counts.get(c.id, empty).values()) + essays.get(c.id, 0),
            difficulty_counts=counts.get(c.id, empty),
            essay_count=essays.get(c.id, 0),
        )
        for c in categories
    ]


@router.post("/question-categories", response_model=QuestionCategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(payload: QuestionCategoryIn, db: Session = Depends(get_db)):
    _check_category_name(db, payload.name)
    category = QuestionCategory(name=payload.name)
    db.add(category)
    _commit(db, DUPLICATE_CATEGORY)
    return category


@router.put("/question-categories/{category_id}", response_model=QuestionCategoryOut)
def rename_category(category_id: int, payload: QuestionCategoryIn, db: Session = Depends(get_db)):
    category = _get_category(db, category_id)
    if category.is_default:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể đổi tên danh mục mặc định")
    _check_category_name(db, payload.name, exclude_id=category_id)
    category.name = payload.name
    _commit(db, DUPLICATE_CATEGORY)
    return category


@router.delete("/question-categories/{category_id}", response_model=QuestionCategoryDeleteOut)
def delete_category(category_id: int, db: Session = Depends(get_db)):
    """Xóa danh mục; câu hỏi, đề thi bên trong chuyển sang "Khác". Kỳ thực hành có danh mục riêng (practice_router)."""
    category = _get_category(db, category_id)
    if category.is_default:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể xóa danh mục mặc định")
    default = service.default_category(db)
    moved = (
        db.query(Question)
        .filter(Question.category_id == category_id)
        .update(
            # Đổi danh mục không tính là sửa câu hỏi: giữ nguyên ngày sửa
            {Question.category_id: default.id, Question.updated_at: Question.updated_at},
            synchronize_session=False,
        )
    )
    db.query(Exam).filter(Exam.category_id == category_id).update(
        {Exam.category_id: default.id, Exam.updated_at: Exam.updated_at}, synchronize_session=False
    )
    db.delete(category)
    _commit(
        db,
        HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Danh mục vừa có thêm câu hỏi hoặc đề thi, vui lòng thử xóa lại"
        ),
    )
    return QuestionCategoryDeleteOut(moved_count=moved, default_category_name=default.name)


# ---------- Nhập từ file Excel ----------


@router.get("/questions/import-template")
def download_import_template(db: Session = Depends(get_db)):
    return Response(
        service.import_template(db),
        media_type=excel.XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote('mau-nhap-cau-hoi.xlsx')}"},
    )


@router.post("/questions/import/preview", response_model=QuestionImportPreview)
def preview_import(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Đọc + kiểm tra từng dòng, không ghi gì."""
    result = service.read_questions(db, excel.read_upload(file))
    if bad := [row for row in result.rows if row.status == "error"]:
        # API vẫn trả 200 (lỗi nằm ở từng dòng) nên phải tự ghi nhật ký
        system_log.record(
            LogLevel.WARNING,
            f"File “{file.filename}”: {len(bad)}/{len(result.rows)} dòng câu hỏi lỗi, không nhập được. "
            + "; ".join(f"dòng {row.row_number}: {row.message}" for row in bad[:5]),
            source=LogSource.IMPORT,
            hint="Sửa các dòng lỗi trong file rồi nhập lại; câu hỏi đã có sẽ tự được bỏ qua.",
            details={
                "file": file.filename,
                "total_rows": len(result.rows),
                "errors": [{"row": row.row_number, "message": row.message} for row in bad[:200]],
            },
        )
    return result


@router.post("/questions/import", response_model=QuestionImportResult)
def import_questions(
    file: UploadFile = File(...), db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Nhập mọi dòng hợp lệ trong 1 lần ghi (được cả hoặc không được gì). Câu hỏi đã có thì bỏ qua."""
    rows = service.read_questions(db, excel.read_upload(file)).rows
    conflict = HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Ngân hàng câu hỏi vừa được người khác cập nhật, chưa nhập gì. Vui lòng thử lại.",
    )
    try:
        created = service.add_questions(db, rows, current_user.id)
    except IntegrityError as exc:
        db.rollback()
        raise conflict from exc
    _commit(db, conflict)
    return QuestionImportResult(
        created=created,
        skipped=sum(row.status == "exists" for row in rows),
        errors=sum(row.status == "error" for row in rows),
    )


# ---------- Câu hỏi ----------


def _get_question(db: Session, question_id: int) -> Question:
    question = db.get(Question, question_id)
    if question is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy câu hỏi")
    return question


def _apply(db: Session, question: Question, payload: QuestionIn) -> None:
    if error := service.check_options(payload.type, payload.options):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=error)
    digest = service.content_hash(payload.content)
    if db.query(Question.id).filter(Question.content_hash == digest, Question.id != question.id).first():
        raise DUPLICATE_QUESTION
    question.category = _get_category(db, payload.category_id)
    question.content = payload.content
    question.content_hash = digest
    question.difficulty = payload.difficulty
    question.type = payload.type
    question.options = service.option_rows(payload.options)
    question.sample_answer = (payload.sample_answer or None) if payload.type is QuestionType.ESSAY else None


@router.get("/questions", response_model=QuestionPage)
def list_questions(
    search: str | None = Query(None, max_length=200),
    category_id: int | None = None,
    difficulty: QuestionDifficulty | None = None,
    question_type: QuestionType | None = Query(None, alias="type"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Tìm theo mã hoặc nội dung. Mới nhất trước; các câu nhập cùng 1 file giữ thứ tự trong file."""
    query = db.query(Question)
    for word in (search or "").split():
        escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        match = Question.content.like(f"%{escaped}%")
        if code := re.fullmatch(rf"{QUESTION_CODE_PREFIX}(\d{{1,9}})", word, re.IGNORECASE):
            match = or_(match, Question.id == int(code[1]))
        query = query.filter(match)
    if category_id is not None:
        query = query.filter(Question.category_id == category_id)
    if difficulty is not None:
        query = query.filter(Question.difficulty == difficulty)
    if question_type is not None:
        query = query.filter(Question.type == question_type)
    total = query.count()
    items = (
        query.order_by(Question.created_at.desc(), Question.id).offset((page - 1) * page_size).limit(page_size).all()
    )
    return QuestionPage(items=items, total=total)


@router.post("/questions", response_model=QuestionOut, status_code=status.HTTP_201_CREATED)
def create_question(
    payload: QuestionIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    question = Question(created_by_id=current_user.id)
    _apply(db, question, payload)
    db.add(question)
    _commit(db, DUPLICATE_QUESTION)
    return question


@router.put("/questions/{question_id}", response_model=QuestionOut)
def update_question(question_id: int, payload: QuestionIn, db: Session = Depends(get_db)):
    question = _get_question(db, question_id)
    _apply(db, question, payload)
    _commit(db, DUPLICATE_QUESTION)
    return question


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(question_id: int, db: Session = Depends(get_db)):
    db.delete(_get_question(db, question_id))
    db.commit()


def _found_questions(db: Session, ids: list[int]) -> tuple[list[Question], list[BulkSkipOut]]:
    found = {q.id: q for q in db.query(Question).filter(Question.id.in_(ids))}
    missing = [BulkSkipOut(code=f"{QUESTION_CODE_PREFIX}{i:04d}", reason=bulk.NOT_FOUND) for i in ids if i not in found]
    return [found[i] for i in ids if i in found], missing


@router.post("/questions/bulk-delete", response_model=BulkResultOut)
def bulk_delete_questions(payload: BulkIdsIn, db: Session = Depends(get_db)):
    """Xóa vĩnh viễn nhiều câu (như xóa từng câu: đề đã tạo vẫn giữ bản chép của câu hỏi)."""
    questions, skipped = _found_questions(db, payload.ids)
    for question in questions:
        db.delete(question)
    db.commit()
    return bulk.finish("Xóa câu hỏi hàng loạt", len(questions), skipped)


@router.post("/questions/bulk-update", response_model=BulkResultOut)
def bulk_update_questions(payload: QuestionBulkUpdateIn, db: Session = Depends(get_db)):
    """Đổi danh mục và/hoặc độ khó cho nhiều câu cùng lúc."""
    category = _get_category(db, payload.category_id) if payload.category_id is not None else None
    questions, skipped = _found_questions(db, payload.ids)
    for question in questions:
        if category is not None:
            question.category = category
        if payload.difficulty is not None:
            question.difficulty = payload.difficulty
    db.commit()
    return bulk.finish("Sửa câu hỏi hàng loạt", len(questions), skipped)
