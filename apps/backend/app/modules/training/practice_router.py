"""Kỳ đánh giá thực hành: cấu hình checklist tiêu chí (mỗi tiêu chí bao nhiêu điểm, bao nhiêu % là đạt) và chấm từng
người. Người được chấm = 1 tài khoản hoặc nhập tay (họ tên + cơ sở / phòng ban). Kết quả xem ở results_router.py.
Bảng kỳ, xóa / khôi phục dùng chung survey_router.py."""

from collections import defaultdict
from decimal import ROUND_DOWN, Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common import excel
from app.common.access import can_view_exam_archive, require_module_manage
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.personnel import Department
from app.models.training import (
    DEFAULT_QUESTION_CATEGORY,
    ExamKind,
    ExamStatus,
    ExamSurvey,
    PracticeCategory,
    PracticeCriterion,
    PracticeEvaluation,
    PracticeEvaluationItem,
)
from app.models.user import User
from app.modules.training import exam_service as service
from app.modules.training.exam_schemas import CategoryBriefOut
from app.modules.training.schemas import QuestionCategoryDeleteOut, QuestionCategoryIn
from app.modules.training.practice_schemas import (
    CriterionOut,
    EvaluationIn,
    EvaluationItemOut,
    EvaluationOut,
    PracticeCategoryOut,
    PracticeDetailOut,
    PracticeSurveyIn,
)

router = APIRouter(
    prefix="/training/practice",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training")), Depends(service.require_visible_survey)],
)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Dữ liệu vừa thay đổi, vui lòng thử lại") from exc


def _get(db: Session, survey_id: int) -> ExamSurvey:
    survey = db.get(ExamSurvey, survey_id)
    if survey is None or survey.kind is not ExamKind.PRACTICE:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kỳ đánh giá thực hành")
    return survey


def _category(db: Session, category_id: int) -> PracticeCategory:
    category = db.get(PracticeCategory, category_id)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy danh mục (có thể vừa bị xóa), hãy chọn lại"
        )
    return category


def default_practice_category(db: Session) -> PracticeCategory:
    """Danh mục "Khác" (migration tạo sẵn; mất thì tạo lại)."""
    category = db.query(PracticeCategory).filter(PracticeCategory.is_default.is_(True)).first()
    if category is None:
        category = PracticeCategory(name=DEFAULT_QUESTION_CATEGORY, is_default=True)
        db.add(category)
        db.flush()
    return category


DUPLICATE_CATEGORY = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tên danh mục đã có")


def _check_category_name(db: Session, name: str, exclude_id: int | None = None) -> None:
    """Trùng tên = trùng sau khi bỏ dấu cách thừa, hoa/thường (như danh mục câu hỏi)."""
    key = excel.text_key(name)
    if not key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tên danh mục phải có chữ hoặc số")
    if any(c.id != exclude_id and excel.text_key(c.name) == key for c in db.query(PracticeCategory)):
        raise DUPLICATE_CATEGORY


def _commit_category(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DUPLICATE_CATEGORY from exc


# ---------- Danh mục kỳ thực hành (khai báo trước "/{survey_id}" để không bị hiểu là mã kỳ) ----------


@router.get("/categories", response_model=list[PracticeCategoryOut])
def list_categories(db: Session = Depends(get_db)):
    """Danh mục kèm số kỳ, "Khác" luôn đứng cuối."""
    default_practice_category(db)
    db.commit()
    counts = dict(
        db.query(ExamSurvey.category_id, func.count(ExamSurvey.id))
        .filter(ExamSurvey.kind == ExamKind.PRACTICE)
        .group_by(ExamSurvey.category_id)
        .all()
    )
    categories = db.query(PracticeCategory).order_by(PracticeCategory.is_default, PracticeCategory.name)
    return [
        PracticeCategoryOut(id=c.id, name=c.name, is_default=c.is_default, survey_count=counts.get(c.id, 0))
        for c in categories
    ]


@router.post("/categories", response_model=PracticeCategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(payload: QuestionCategoryIn, db: Session = Depends(get_db)):
    _check_category_name(db, payload.name)
    category = PracticeCategory(name=payload.name)
    db.add(category)
    _commit_category(db)
    return PracticeCategoryOut(id=category.id, name=category.name, is_default=False, survey_count=0)


@router.put("/categories/{category_id}", response_model=PracticeCategoryOut)
def rename_category(category_id: int, payload: QuestionCategoryIn, db: Session = Depends(get_db)):
    category = _category(db, category_id)
    if category.is_default:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể đổi tên danh mục mặc định")
    _check_category_name(db, payload.name, exclude_id=category_id)
    category.name = payload.name
    _commit_category(db)
    count = db.query(ExamSurvey).filter(ExamSurvey.category_id == category_id).count()
    return PracticeCategoryOut(id=category.id, name=category.name, is_default=False, survey_count=count)


@router.delete("/categories/{category_id}", response_model=QuestionCategoryDeleteOut)
def delete_category(category_id: int, db: Session = Depends(get_db)):
    """Xóa danh mục; các kỳ thực hành bên trong (kể cả trong Lưu trữ) chuyển sang "Khác"."""
    category = _category(db, category_id)
    if category.is_default:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể xóa danh mục mặc định")
    default = default_practice_category(db)
    moved = (
        db.query(ExamSurvey)
        .filter(ExamSurvey.category_id == category_id)
        # Đổi danh mục không tính là sửa kỳ: giữ nguyên ngày sửa
        .update({ExamSurvey.category_id: default.id, ExamSurvey.updated_at: ExamSurvey.updated_at}, synchronize_session=False)
    )
    db.delete(category)
    _commit(db)
    return QuestionCategoryDeleteOut(moved_count=moved, default_category_name=default.name)


def percent_of(score: Decimal, total: Decimal) -> float:
    """% tổng điểm, làm tròn XUỐNG 1 số lẻ: không hiện 50% mà vẫn không đạt."""
    value = score * 100 / total if total else Decimal(0)
    return float(value.quantize(Decimal("0.1"), rounding=ROUND_DOWN))


def detail_out(db: Session, survey: ExamSurvey) -> PracticeDetailOut:
    summary = service.survey_summaries(db, [survey])[0]
    return PracticeDetailOut(
        **summary.model_dump(),
        category=CategoryBriefOut(id=survey.category.id, name=survey.category.name) if survey.category else None,
        criteria=[CriterionOut(id=c.id, content=c.content, points=float(c.points)) for c in survey.criteria],
        total_points=float(sum((c.points for c in survey.criteria), Decimal(0))),
    )


def evaluation_out(evaluation: PracticeEvaluation, criteria: dict[int, PracticeCriterion]) -> EvaluationOut:
    achieved = {i.criterion_id: i.achieved for i in evaluation.items}
    return EvaluationOut(
        id=evaluation.id,
        score=float(evaluation.score),
        total_points=float(evaluation.total_points),
        percent=percent_of(evaluation.score, evaluation.total_points),
        pass_percent=evaluation.pass_percent,
        passed=evaluation.passed,
        note=evaluation.note,
        evaluator_name=service.display_name(evaluation.evaluator),
        created_at=evaluation.created_at,
        items=[
            EvaluationItemOut(content=c.content, points=float(c.points), achieved=achieved.get(c.id, False))
            for c in sorted(criteria.values(), key=lambda c: c.position)
            if c.id in achieved
        ],
    )


def _apply(db: Session, survey: ExamSurvey, payload: PracticeSurveyIn) -> None:
    """Ghi cấu hình. Đã có lượt chấm thì không đổi tiêu chí, điểm, % đạt (409) - vẫn đổi tên, danh mục, trạng thái."""
    category = _category(db, payload.category_id)
    evaluated = survey.id is not None and db.query(PracticeEvaluation.id).filter_by(survey_id=survey.id).first()
    wanted = [(c.id, c.content, Decimal(c.points).quantize(Decimal("0.01"))) for c in payload.criteria]
    if evaluated:
        current = [(c.id, c.content, Decimal(c.points).quantize(Decimal("0.01"))) for c in survey.criteria]
        if current != wanted or payload.pass_percent != survey.pass_percent:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kỳ đã có lượt đánh giá nên không đổi tiêu chí, điểm, % đạt được nữa. Hãy tạo kỳ mới.",
            )
    else:
        existing = {c.id: c for c in survey.criteria}
        if unknown := [c.id for c in payload.criteria if c.id is not None and c.id not in existing]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Tiêu chí {unknown} không thuộc kỳ này. Vui lòng tải lại trang.",
            )
        kept = []
        for position, item in enumerate(payload.criteria, start=1):
            criterion = existing.get(item.id) if item.id is not None else None
            if criterion is None:
                criterion = PracticeCriterion()
            criterion.position = position
            criterion.content = item.content
            criterion.points = item.points
            kept.append(criterion)
        survey.criteria = kept
        survey.pass_percent = payload.pass_percent
    survey.name = payload.name
    survey.category_id = category.id
    service.mark_published(survey, payload.status)


@router.post("", response_model=PracticeDetailOut, status_code=status.HTTP_201_CREATED)
def create_practice(
    payload: PracticeSurveyIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    survey = ExamSurvey(
        kind=ExamKind.PRACTICE,
        name=payload.name,
        pass_percent=payload.pass_percent,
        duration_minutes=0,  # không áp dụng cho thực hành
        allow_retake=True,  # chấm lại nhiều lần, lấy lượt tốt nhất
        created_by_id=current_user.id,
    )
    db.add(survey)
    _apply(db, survey, payload)
    _commit(db)
    return detail_out(db, survey)


@router.get("/{survey_id}", response_model=PracticeDetailOut)
def get_practice(survey_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    survey = _get(db, survey_id)
    if survey.archived_at is not None and not can_view_exam_archive(db, current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kỳ đánh giá thực hành")
    return detail_out(db, survey)


@router.put("/{survey_id}", response_model=PracticeDetailOut)
def update_practice(survey_id: int, payload: PracticeSurveyIn, db: Session = Depends(get_db)):
    service.lock_survey(db, survey_id)
    survey = _get(db, survey_id)
    if survey.archived_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Kỳ đang nằm trong Lưu trữ, cần khôi phục trước khi thao tác"
        )
    _apply(db, survey, payload)
    _commit(db)
    return detail_out(db, survey)


@router.post("/{survey_id}/evaluations", response_model=EvaluationOut, status_code=status.HTTP_201_CREATED)
def create_evaluation(
    survey_id: int, payload: EvaluationIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Chấm 1 người. Kỳ phải đang công khai. Điểm = tổng điểm các tiêu chí đạt; đạt khi ≥ % đạt của kỳ."""
    service.lock_survey(db, survey_id)
    survey = _get(db, survey_id)
    if survey.archived_at is not None or survey.status is not ExamStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ chưa công khai hoặc đã xóa nên chưa đánh giá được"
        )
    if survey.is_closed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ đang bị khóa, cần mở khóa trước khi đánh giá"
        )
    criteria = {c.id: c for c in survey.criteria}
    if not criteria:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ chưa có tiêu chí nào")
    if unknown := set(payload.achieved_ids) - set(criteria):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Tiêu chí {sorted(unknown)} không thuộc kỳ này. Vui lòng tải lại trang.",
        )
    if payload.user_id is not None and db.get(User, payload.user_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài khoản được đánh giá")
    if payload.department_id is not None and db.get(Department, payload.department_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy cơ sở / phòng ban")
    achieved = set(payload.achieved_ids)
    total = sum((c.points for c in criteria.values()), Decimal(0))
    score = sum((c.points for c in criteria.values() if c.id in achieved), Decimal(0))
    evaluation = PracticeEvaluation(
        survey_id=survey.id,
        user_id=payload.user_id,
        person_name=payload.person_name if payload.user_id is None else None,
        department_id=payload.department_id if payload.user_id is None else None,
        evaluator_id=current_user.id,
        score=score,
        total_points=total,
        pass_percent=survey.pass_percent,
        passed=total > 0 and score * 100 >= survey.pass_percent * total,
        note=payload.note or None,
        items=[PracticeEvaluationItem(criterion_id=c, achieved=c in achieved) for c in criteria],
    )
    db.add(evaluation)
    _commit(db)
    db.refresh(evaluation)
    return evaluation_out(evaluation, criteria)


def load_evaluations(db: Session, survey_ids: list[int]) -> dict[int, list[PracticeEvaluation]]:
    """{kỳ: [lượt chấm, cũ trước]} kèm tài khoản / cơ sở / người chấm."""
    result: dict[int, list[PracticeEvaluation]] = defaultdict(list)
    if not survey_ids:
        return result
    for evaluation in (
        db.query(PracticeEvaluation)
        .filter(PracticeEvaluation.survey_id.in_(survey_ids))
        .order_by(PracticeEvaluation.created_at, PracticeEvaluation.id)
    ):
        result[evaluation.survey_id].append(evaluation)
    return result


def person_key(evaluation: PracticeEvaluation) -> str:
    """Cùng 1 người: cùng tài khoản; nhập tay thì cùng họ tên (không phân biệt hoa/thường, khoảng trắng) + cơ sở."""
    if evaluation.user_id is not None:
        return f"user:{evaluation.user_id}"
    name = " ".join((evaluation.person_name or "").casefold().split())
    return f"name:{name}|dept:{evaluation.department_id}"


def best_of(evaluations: list[PracticeEvaluation]) -> PracticeEvaluation:
    """Lượt được tính: % cao nhất, bằng nhau thì lượt trước."""
    return max(
        enumerate(evaluations),
        key=lambda pair: (pair[1].score / pair[1].total_points if pair[1].total_points else 0, -pair[0]),
    )[1]
