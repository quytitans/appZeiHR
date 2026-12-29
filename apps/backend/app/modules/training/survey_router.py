"""Kỳ khảo sát: nhóm các đề thi + mọi cấu hình thi. Chỉ người quản lý Đào tạo nội bộ (đề có sẵn đáp án đúng)."""

from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.common import system_log
from app.common.access import ACCESS_ADMIN_ROLES, can_view_exam_archive, require_module_manage
from app.common.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.personnel import Employee, EmployeeStatus
from app.models.system_log import LogLevel
from app.models.training import Exam, ExamKind, ExamStatus, ExamSurvey, QuestionCategory
from app.models.user import User
from app.modules.training import bulk
from app.modules.training import exam_service as service
from app.modules.training.attempt_service import utc_now
from app.modules.training.schemas import BulkIdsIn, BulkResultOut, BulkSkipOut
from app.modules.training.exam_schemas import (
    CandidateOut,
    ExamCandidatesIn,
    ExamGenerateOut,
    QuestionCountsIn,
    SurveyCreateIn,
    SurveyDetailOut,
    SurveyPage,
    SurveySettingsIn,
    SurveySummaryOut,
)

router = APIRouter(
    prefix="/training/surveys",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training")), Depends(service.require_visible_survey)],
)

CHANGED = HTTPException(
    status_code=status.HTTP_409_CONFLICT, detail="Dữ liệu vừa được người khác thay đổi, vui lòng thử lại"
)
# Giờ VN - created_at lưu theo giờ máy chủ DB (cùng múi giờ), lọc theo ngày tính trọn ngày
DAY = timedelta(days=1)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CHANGED from exc


def _get_survey(db: Session, survey_id: int, *options) -> ExamSurvey:
    survey = db.query(ExamSurvey).options(*options).filter(ExamSurvey.id == survey_id).first()
    if survey is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kỳ khảo sát")
    return survey


def _editable_survey(db: Session, survey_id: int, theory_only: bool = True) -> ExamSurvey:
    """Kỳ để SỬA: đã khóa dòng, không nằm trong Lưu trữ. theory_only: thao tác chỉ dành cho kỳ lý thuyết
    (cấu hình thi, đề, người thi); kỳ thực hành sửa ở practice_router.py."""
    service.lock_survey(db, survey_id)
    survey = _get_survey(db, survey_id)
    if survey.archived_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Kỳ đang nằm trong Lưu trữ, cần khôi phục trước khi thao tác"
        )
    if theory_only and survey.kind is not ExamKind.THEORY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ đánh giá thực hành không có đề, người thi, hạn làm bài"
        )
    return survey


def eligible_users(db: Session):
    """Tài khoản chọn được vào danh sách thi: đang mở, không phải nhân viên đã nghỉ việc."""
    return (
        db.query(User)
        .outerjoin(Employee, Employee.user_id == User.id)
        .filter(User.is_active.is_(True), or_(Employee.id.is_(None), Employee.status != EmployeeStatus.TERMINATED))
    )


def _pick_candidates(db: Session, user_ids: set[int]) -> list[User]:
    """Tài khoản theo id, chặn nếu có người không chọn được nữa (bị khóa / nghỉ việc trong lúc đang chọn)."""
    users = eligible_users(db).filter(User.id.in_(user_ids)).all() if user_ids else []
    if len(users) != len(user_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Có tài khoản đã bị khóa, nghỉ việc hoặc không tồn tại. Vui lòng mở lại danh sách rồi chọn lại.",
        )
    return users


def _log_short(survey: ExamSurvey, exams_out, payload: QuestionCountsIn, category: QuestionCategory, notices) -> None:
    wanted = sum(payload.wanted.values())
    if exams_out[0].question_count < wanted:
        # API vẫn trả 201 nhưng đề ít câu hơn yêu cầu -> tự ghi nhật ký
        system_log.record(
            LogLevel.WARNING,
            f"Kỳ khảo sát “{survey.name}”: mỗi đề chỉ có {exams_out[0].question_count}/{wanted} câu vì "
            f"danh mục “{category.name}” không đủ câu hỏi.",
            hint="Thêm câu hỏi vào danh mục rồi bổ sung câu cho đề.",
            details={"survey": survey.code, "exams": [e.code for e in exams_out], "notices": notices},
        )


def _generate(db: Session, survey: ExamSurvey, payload: QuestionCountsIn, user_id: int):
    category = db.get(QuestionCategory, payload.category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy danh mục")
    exams, notices = service.generate(
        db,
        survey=survey,
        category_id=category.id,
        wanted=payload.wanted,
        essay_percent=payload.essay_percent,
        exam_count=payload.exam_count,
        user_id=user_id,
    )
    if not exams:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Danh mục “{category.name}” chưa có câu {'hỏi' if payload.essay_percent else 'trắc nghiệm'} nào, "
            "không tạo được đề thi",
        )
    return exams, notices, category


@router.get("", response_model=SurveyPage)
def list_surveys(
    search: str | None = Query(None, max_length=200),
    created_from: date | None = None,
    created_to: date | None = None,
    category_id: int | None = None,
    practice_category_id: int | None = None,
    archived: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tìm theo mã / tên và khoảng ngày tạo (tính trọn ngày). Mới nhất trước.
    archived=true: các kỳ trong Lưu trữ, xóa gần nhất trước, cần quyền xem Lưu trữ."""
    if archived and not can_view_exam_archive(db, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bạn không được phân quyền xem Lưu trữ")
    query = db.query(ExamSurvey).filter(
        ExamSurvey.archived_at.is_not(None) if archived else ExamSurvey.archived_at.is_(None),
        *service.survey_search_conditions(search),
        *service.survey_scope(current_user),
    )
    if category_id is not None:
        # Kỳ có ít nhất 1 đề (chưa lưu trữ) thuộc danh mục này
        query = query.filter(ExamSurvey.exams.any(and_(Exam.category_id == category_id, Exam.archived_at.is_(None))))
    if practice_category_id is not None:
        # Danh mục riêng của kỳ thực hành
        query = query.filter(ExamSurvey.kind == ExamKind.PRACTICE, ExamSurvey.category_id == practice_category_id)
    if created_from is not None:
        query = query.filter(ExamSurvey.created_at >= datetime.combine(created_from, time.min))
    if created_to is not None:
        query = query.filter(ExamSurvey.created_at < datetime.combine(created_to, time.min) + DAY)
    total = query.count()
    newest = ExamSurvey.archived_at if archived else ExamSurvey.created_at
    surveys = query.order_by(newest.desc(), ExamSurvey.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return SurveyPage(items=service.survey_summaries(db, surveys), total=total)


@router.post("", response_model=ExamGenerateOut, status_code=status.HTTP_201_CREATED)
def create_survey(payload: SurveyCreateIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Tạo kỳ (Bản nháp) kèm 1 hoặc nhiều đề và người thi (nếu đã chọn). Thiếu câu ở độ khó nào thì bù bằng độ khó khác và báo trong notices."""
    survey = ExamSurvey(
        name=payload.name,
        pass_percent=payload.pass_percent,
        duration_minutes=payload.duration_minutes,
        due_date=payload.due_date,
        allow_retake=payload.allow_retake,
        created_by_id=current_user.id,
        candidates=_pick_candidates(db, set(payload.user_ids)),
    )
    db.add(survey)
    db.flush()
    exams, notices, category = _generate(db, survey, payload, current_user.id)
    _commit(db)
    exams_out = service.summaries(db, exams)
    _log_short(survey, exams_out, payload, category, notices)
    return ExamGenerateOut(survey=service.survey_summaries(db, [survey])[0], exams=exams_out, notices=notices)


@router.get("/candidate-options", response_model=list[CandidateOut])
def list_candidate_options(db: Session = Depends(get_db)):
    """Mọi tài khoản chọn được, kèm thuộc tính để lọc (cơ sở / phòng ban, chức danh, Zei Level...)."""
    return service.sort_people(eligible_users(db).options(*service.with_profile()).all())


@router.get("/{survey_id}", response_model=SurveyDetailOut)
def get_survey(survey_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    people = selectinload(ExamSurvey.candidates).selectinload(User.employee)
    survey = _get_survey(
        db, survey_id, people.selectinload(Employee.position), people.selectinload(Employee.department)
    )
    if survey.archived_at is not None and not can_view_exam_archive(db, current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kỳ khảo sát")
    exams = db.query(Exam).filter(Exam.survey_id == survey_id).order_by(Exam.archived_at.isnot(None), Exam.id).all()
    return SurveyDetailOut(
        **service.survey_summaries(db, [survey])[0].model_dump(),
        exams=service.summaries(db, exams),
        candidates=service.sort_people(survey.candidates),
        attempted_user_ids=sorted(service.survey_attempted_user_ids(db, survey_id)),
    )


@router.put("/{survey_id}", response_model=SurveySummaryOut)
def update_survey(survey_id: int, payload: SurveySettingsIn, db: Session = Depends(get_db)):
    """Cấu hình kỳ. Đã có người làm bài: vẫn đổi được tên, hạn, trạng thái; số phút, % đạt, thi lại thì khóa (để kết
    quả các lượt so được với nhau). Đặt / giữ Công khai thì kỳ phải đủ mọi thứ, xem service.survey_publish_errors."""
    survey = _editable_survey(db, survey_id)
    if service.survey_attempted_user_ids(db, survey_id) and (
        payload.pass_percent != survey.pass_percent
        or payload.duration_minutes != survey.duration_minutes
        or payload.allow_retake != survey.allow_retake
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kỳ đã có người làm bài nên không đổi số phút, % đạt, thi lại được nữa. Hãy tạo kỳ mới.",
        )
    # Kỳ đã quá hạn vẫn đổi được tên...; chỉ chặn khi công khai với hạn trong quá khứ
    check_due = survey.status is not ExamStatus.PUBLISHED or payload.due_date != survey.due_date
    survey.name = payload.name
    survey.pass_percent = payload.pass_percent
    survey.duration_minutes = payload.duration_minutes
    survey.due_date = payload.due_date
    survey.allow_retake = payload.allow_retake
    if payload.status is ExamStatus.PUBLISHED:
        db.flush()
        errors = service.survey_publish_errors(service.survey_summaries(db, [survey])[0])
        if check_due and survey.is_overdue:
            errors.append("Hạn làm bài đã qua")
        if errors:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail=f"Chưa công khai được: {'; '.join(errors)}"
            )
    service.mark_published(survey, payload.status)
    _commit(db)
    return service.survey_summaries(db, [survey])[0]


@router.post("/{survey_id}/exams", response_model=ExamGenerateOut, status_code=status.HTTP_201_CREATED)
def add_exams(
    survey_id: int, payload: QuestionCountsIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Sinh thêm đề vào kỳ. Kỳ đang công khai thì đề mới chỉ được giao khi đã đủ câu và đủ điểm."""
    user_id = current_user.id
    survey = _editable_survey(db, survey_id)
    exams, notices, category = _generate(db, survey, payload, user_id)
    _commit(db)
    exams_out = service.summaries(db, exams)
    _log_short(survey, exams_out, payload, category, notices)
    return ExamGenerateOut(survey=service.survey_summaries(db, [survey])[0], exams=exams_out, notices=notices)


@router.put("/{survey_id}/candidates", response_model=SurveySummaryOut)
def update_candidates(survey_id: int, payload: ExamCandidatesIn, db: Session = Depends(get_db)):
    """Ghi đè danh sách người thi. Người đã làm bài luôn được giữ lại."""
    survey = _editable_survey(db, survey_id)
    attempted = service.survey_attempted_user_ids(db, survey_id)
    kept = [u for u in survey.candidates if u.id in attempted]
    users = _pick_candidates(db, set(payload.user_ids) - {u.id for u in kept})
    if not users and not kept and survey.status is ExamStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kỳ đang công khai phải có người thi. Chuyển về Bản nháp trước nếu muốn bỏ hết.",
        )
    survey.candidates = kept + users
    _commit(db)
    return service.survey_summaries(db, [survey])[0]


class SurveyLockIn(BaseModel):
    closed: bool


@router.put("/{survey_id}/lock", response_model=SurveySummaryOut)
def set_survey_lock(survey_id: int, payload: SurveyLockIn, db: Session = Depends(get_db)):
    """Khóa / mở khóa kỳ (người tạo, System Admin, CEO). Khóa: không ai bắt đầu thi, thi lại hay (kỳ thực hành) chấm
    thêm; đang làm dở thì làm nốt, kết quả đã có vẫn xem được."""
    survey = _editable_survey(db, survey_id, theory_only=False)
    survey.is_closed = payload.closed
    _commit(db)
    return service.survey_summaries(db, [survey])[0]


class SurveyBulkStatusIn(BulkIdsIn):
    status: ExamStatus


def _bulk_survey(db: Session, survey_id: int, visible: set[int]) -> tuple[ExamSurvey | None, str | None]:
    """Khóa + đọc 1 kỳ trong thao tác hàng loạt: (kỳ, None) hoặc (kỳ / None, lý do bỏ qua)."""
    if survey_id not in visible:
        return None, bulk.NOT_FOUND
    service.lock_survey(db, survey_id)
    survey = db.get(ExamSurvey, survey_id)
    if survey is None:
        return None, bulk.NOT_FOUND
    if survey.archived_at is not None:
        return survey, "Đang nằm trong Lưu trữ"
    return survey, None


def _skip_code(survey: ExamSurvey | None, survey_id: int) -> str:
    return survey.code if survey is not None else f"#{survey_id}"


@router.post("/bulk-status", response_model=BulkResultOut)
def bulk_update_status(
    payload: SurveyBulkStatusIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Công khai / chuyển về nháp nhiều kỳ. Từng kỳ kiểm tra như khi sửa riêng; kỳ chưa đủ điều kiện thì bỏ qua."""
    visible = service.visible_ids(db, current_user, payload.ids)
    done, skipped = 0, []
    for survey_id in payload.ids:
        survey, reason = _bulk_survey(db, survey_id, visible)
        if reason is None and payload.status is ExamStatus.PUBLISHED and survey.status is not ExamStatus.PUBLISHED:
            if survey.kind is ExamKind.PRACTICE:
                errors = [] if survey.criteria else ["Chưa có tiêu chí"]
            else:
                errors = service.survey_publish_errors(service.survey_summaries(db, [survey])[0])
                if survey.is_overdue:
                    errors.append("Hạn làm bài đã qua")
            if errors:
                reason = "; ".join(errors)
        if reason is not None:
            db.rollback()
            skipped.append(BulkSkipOut(code=_skip_code(survey, survey_id), reason=reason))
            continue
        service.mark_published(survey, payload.status)
        _commit(db)
        done += 1
    label = "Công khai" if payload.status is ExamStatus.PUBLISHED else "Chuyển về nháp"
    return bulk.finish(
        f"{label} kỳ khảo sát hàng loạt", done, skipped, hint="Mở từng kỳ bị bỏ qua để bổ sung phần còn thiếu."
    )


@router.post("/bulk-archive", response_model=BulkResultOut)
def bulk_archive(payload: BulkIdsIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Xóa nhiều kỳ = chuyển vào Lưu trữ (như xóa từng kỳ)."""
    user_id = current_user.id
    visible = service.visible_ids(db, current_user, payload.ids)
    done, skipped = 0, []
    for survey_id in payload.ids:
        survey, reason = _bulk_survey(db, survey_id, visible)
        if reason is not None:
            skipped.append(BulkSkipOut(code=_skip_code(survey, survey_id), reason=reason))
            continue
        survey.archived_at = utc_now()
        survey.archived_by_id = user_id
        db.commit()
        done += 1
    return bulk.finish("Xóa kỳ khảo sát hàng loạt", done, skipped)


@router.delete("/{survey_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_survey(survey_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Xóa = chuyển cả kỳ (kèm các đề) vào Lưu trữ: người thi không thấy nữa, ai đang làm thì làm nốt, kết quả còn nguyên."""
    user_id = current_user.id
    survey = _editable_survey(db, survey_id, theory_only=False)
    survey.archived_at = utc_now()
    survey.archived_by_id = user_id
    db.commit()


@router.post(
    "/{survey_id}/restore", response_model=SurveySummaryOut, dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))]
)
def restore_survey(survey_id: int, db: Session = Depends(get_db)):
    """Đưa kỳ về, giữ nguyên trạng thái lúc xóa (đang công khai, còn hạn thì người thi thấy lại ngay)."""
    service.lock_survey(db, survey_id)
    survey = _get_survey(db, survey_id)
    survey.archived_at = None
    survey.archived_by_id = None
    db.commit()
    return service.survey_summaries(db, [survey])[0]
