from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.common.access import (
    ACCESS_ADMIN_ROLES,
    TRAINING_ARCHIVE_KEY,
    can_view_exam_archive,
    get_module_access,
    is_module_blocked,
    require_module_manage,
)
from app.common.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.training import Exam, ExamKind, ExamStatus, ExamSurvey
from app.models.user import User
from app.modules.training import bulk
from app.modules.training import exam_service as service
from app.modules.training.attempt_service import utc_now
from app.modules.training.schemas import BulkIdsIn, BulkResultOut, BulkSkipOut
from app.modules.training.exam_schemas import (
    ExamArchiveInfoOut,
    ExamDetailOut,
    ExamPage,
    ExamPointsIn,
    ExamSettingsIn,
    ExamSummaryOut,
)

# Đề thi (thuộc 1 kỳ khảo sát): chỉ người quản lý Đào tạo nội bộ, kể cả đọc - đề có sẵn đáp án đúng.
# Tạo đề / chọn người thi / cấu hình thi nằm ở survey_router.py
router = APIRouter(
    prefix="/training/exams",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training")), Depends(service.require_visible_survey)],
)

CHANGED = HTTPException(
    status_code=status.HTTP_409_CONFLICT, detail="Dữ liệu vừa được người khác thay đổi, vui lòng thử lại"
)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CHANGED from exc


def _scope(user: User) -> list:
    """Đề theo kỳ chứa nó: ngoài admin và CEO chỉ thấy đề của kỳ mình tạo."""
    return [Exam.survey.has(condition) for condition in service.survey_scope(user)]


def _get_exam(db: Session, exam_id: int, *options) -> Exam:
    exam = db.query(Exam).options(*options).filter(Exam.id == exam_id).first()
    if exam is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đề thi")
    return exam


def _editable_exam(db: Session, exam_id: int) -> Exam:
    """Đề để SỬA: đã khóa dòng, không nằm trong Lưu trữ."""
    service.lock_exam(db, exam_id)
    exam = _get_exam(db, exam_id)
    if exam.archived_at is not None or exam.survey.archived_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Đề (hoặc kỳ chứa đề) đang nằm trong Lưu trữ, cần khôi phục trước khi thao tác",
        )
    return exam


def _unattempted_exam(db: Session, exam_id: int) -> Exam:
    """Đề còn sửa được cấu hình, câu hỏi, điểm: chưa ai bắt đầu làm bài."""
    exam = _editable_exam(db, exam_id)
    if service.attempted_user_ids(db, exam_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Đề đã có người làm bài nên không đổi được nữa. Hãy nhân bản thành đề mới rồi sửa trên bản sao.",
        )
    return exam


def _keep_publishable(db: Session, survey: ExamSurvey) -> None:
    """Kỳ đang công khai phải còn ít nhất 1 đề đủ điều kiện để giao cho người thi. Gọi sau khi sửa đề, trước commit."""
    if survey.status is not ExamStatus.PUBLISHED:
        return
    db.flush()
    if not service.survey_summaries(db, [survey])[0].ready_exam_count:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Kỳ {survey.code} đang công khai, thao tác này làm kỳ không còn đề nào đủ câu và đủ điểm. "
            "Chuyển kỳ về Bản nháp trước, hoặc giữ lại ít nhất 1 đề đủ điều kiện.",
        )


@router.get("", response_model=ExamPage)
def list_exams(
    search: str | None = Query(None, max_length=200),
    archived: bool = False,
    category_id: int | None = None,
    kind: ExamKind | None = None,
    survey_id: int | None = None,
    created_from: date | None = None,
    created_to: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tìm theo mã hoặc tên. Mới nhất trước; các đề tạo cùng 1 lần giữ thứ tự Đề 01, 02...
    archived=true: các đề trong Lưu trữ, xóa gần nhất trước, cần quyền xem Lưu trữ."""
    if archived and not can_view_exam_archive(db, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bạn không được phân quyền xem Lưu trữ đề thi")
    if archived:
        query = db.query(Exam).filter(Exam.archived_at.is_not(None))
    else:
        # Đề của kỳ đã vào Lưu trữ đi theo kỳ, không hiện ở danh sách đề
        query = db.query(Exam).filter(Exam.archived_at.is_(None), Exam.survey.has(ExamSurvey.archived_at.is_(None)))
    query = query.filter(*service.search_conditions(search), *_scope(current_user))
    if category_id is not None:
        query = query.filter(Exam.category_id == category_id)
    if kind is not None:
        query = query.filter(Exam.kind == kind)
    if survey_id is not None:
        query = query.filter(Exam.survey_id == survey_id)
    # Ngày tạo tính trọn ngày (created_at theo giờ máy chủ DB, như danh sách kỳ)
    if created_from is not None:
        query = query.filter(Exam.created_at >= datetime.combine(created_from, time.min))
    if created_to is not None:
        query = query.filter(Exam.created_at < datetime.combine(created_to, time.min) + timedelta(days=1))
    total = query.count()
    newest = Exam.archived_at if archived else Exam.created_at
    exams = query.order_by(newest.desc(), Exam.id).offset((page - 1) * page_size).limit(page_size).all()
    return ExamPage(items=service.summaries(db, exams), total=total)


@router.get("/archive-info", response_model=ExamArchiveInfoOut | None)
def get_archive_info(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Để hiện ô Lưu trữ. Không có quyền xem -> null, giao diện không hiện gì."""
    if not can_view_exam_archive(db, current_user):
        return None
    return ExamArchiveInfoOut(
        item_count=db.query(Exam).filter(Exam.archived_at.is_not(None), *_scope(current_user)).count()
        + db.query(ExamSurvey).filter(ExamSurvey.archived_at.is_not(None), *service.survey_scope(current_user)).count(),
        is_restricted=not get_module_access(db, TRAINING_ARCHIVE_KEY).nobody_selected,
        is_blocked=is_module_blocked(db, TRAINING_ARCHIVE_KEY),
    )


@router.get("/{exam_id}", response_model=ExamDetailOut)
def get_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    exam = _get_exam(db, exam_id, selectinload(Exam.questions))
    archived = exam.archived_at is not None or exam.survey.archived_at is not None
    if archived and not can_view_exam_archive(db, current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đề thi")
    return ExamDetailOut(**service.summaries(db, [exam])[0].model_dump(), questions=exam.questions)


@router.put("/{exam_id}", response_model=ExamSummaryOut)
def update_exam(exam_id: int, payload: ExamSettingsIn, db: Session = Depends(get_db)):
    """Đổi tên, số câu phải có. Cấu hình thi nằm ở kỳ."""
    exam = _unattempted_exam(db, exam_id)
    if payload.target_question_count < len(exam.questions):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=f"Đề đang có {len(exam.questions)} câu, không đặt ít hơn được"
        )
    exam.name = payload.name
    exam.target_question_count = payload.target_question_count
    _keep_publishable(db, exam.survey)
    _commit(db)
    return service.summaries(db, [exam])[0]


@router.post("/bulk-archive", response_model=BulkResultOut)
def bulk_archive(payload: BulkIdsIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Xóa nhiều đề = chuyển vào Lưu trữ, xử lý lần lượt như xóa từng đề: đề làm kỳ đang công khai hết đề đủ điều
    kiện thì giữ lại (báo trong danh sách bỏ qua)."""
    user_id = current_user.id
    visible = {i for (i,) in db.query(Exam.id).filter(Exam.id.in_(payload.ids), *_scope(current_user))}
    done, skipped = 0, []
    for exam_id in payload.ids:
        service.lock_exam(db, exam_id)
        exam = db.get(Exam, exam_id) if exam_id in visible else None
        if exam is None:
            skipped.append(BulkSkipOut(code=f"#{exam_id}", reason=bulk.NOT_FOUND))
            continue
        if exam.archived_at is not None or exam.survey.archived_at is not None:
            skipped.append(BulkSkipOut(code=exam.code, reason="Đề (hoặc kỳ chứa đề) đang nằm trong Lưu trữ"))
            continue
        exam.archived_at = utc_now()
        exam.archived_by_id = user_id
        survey = exam.survey
        if survey.status is ExamStatus.PUBLISHED:
            db.flush()
            if not service.survey_summaries(db, [survey])[0].ready_exam_count:
                code = exam.code
                db.rollback()
                skipped.append(
                    BulkSkipOut(
                        code=code,
                        reason=f"Kỳ {survey.code} đang công khai, phải giữ lại ít nhất 1 đề đủ câu và đủ điểm",
                    )
                )
                continue
        db.commit()
        done += 1
    return bulk.finish(
        "Xóa đề thi hàng loạt", done, skipped, hint="Chuyển kỳ về Bản nháp trước nếu muốn xóa hết đề của kỳ."
    )


@router.delete("/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Xóa = chuyển vào Lưu trữ: không giao cho người thi nữa, ai đang làm thì được làm nốt, kết quả còn nguyên."""
    user_id = current_user.id
    exam = _editable_exam(db, exam_id)
    exam.archived_at = utc_now()
    exam.archived_by_id = user_id
    _keep_publishable(db, exam.survey)
    db.commit()


@router.post(
    "/{exam_id}/restore", response_model=ExamSummaryOut, dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))]
)
def restore_exam(exam_id: int, db: Session = Depends(get_db)):
    """Đưa đề về kỳ của nó: kỳ đang công khai và đề đủ điều kiện thì lại được giao cho người thi."""
    service.lock_exam(db, exam_id)
    exam = _get_exam(db, exam_id)
    exam.archived_at = None
    exam.archived_by_id = None
    db.commit()
    return service.summaries(db, [exam])[0]


@router.post("/{exam_id}/clone", response_model=ExamSummaryOut, status_code=status.HTTP_201_CREATED)
def clone_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    user_id = current_user.id
    copy = service.clone(db, _editable_exam(db, exam_id), user_id)
    _commit(db)
    return service.summaries(db, [copy])[0]


@router.post("/{exam_id}/fill", response_model=ExamSummaryOut)
def fill_exam(exam_id: int, db: Session = Depends(get_db)):
    """Bổ sung câu hỏi cho đề đang thiếu, lấy ngẫu nhiên từ cùng danh mục."""
    exam = _unattempted_exam(db, exam_id)
    if not service.fill_questions(db, exam):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Danh mục “{exam.category.name}” không còn câu nào chưa có trong đề. "
            "Thêm câu hỏi vào ngân hàng hoặc giảm số câu của đề.",
        )
    _commit(db)
    return service.summaries(db, [exam])[0]


@router.put("/{exam_id}/points", response_model=ExamSummaryOut)
def update_points(exam_id: int, payload: ExamPointsIn, db: Session = Depends(get_db)):
    """Đặt điểm cho các câu gửi lên (null = chưa cấu hình), câu không gửi giữ nguyên."""
    exam = _unattempted_exam(db, exam_id)
    questions = {q.id: q for q in exam.questions}
    if any(p.id not in questions for p in payload.questions):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Có câu hỏi không thuộc đề thi này")
    for point in payload.questions:
        questions[point.id].points = point.points
    _keep_publishable(db, exam.survey)
    _commit(db)
    return service.summaries(db, [exam])[0]
