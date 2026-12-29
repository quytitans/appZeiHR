"""Phần của người thi: KỲ KHẢO SÁT được giao, làm bài, kết quả của chính mình. {survey_id} trong đường dẫn là mã kỳ;
mỗi lượt thi nhận ngẫu nhiên 1 đề đủ điều kiện trong kỳ. KHÔNG trả đáp án đúng ở router này, trừ review_exam."""

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.common.access import require_module_access
from app.common.dates import today_vn
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.training import (
    OVERDUE_VISIBLE,
    AttemptEnd,
    Exam,
    ExamAttempt,
    ExamKind,
    ExamStatus,
    ExamSurvey,
    PracticeEvaluation,
)
from app.models.user import User
from app.modules.training import attempt_service as service
from app.modules.training import exam_service
from app.modules.training.attempt_schemas import (
    AnswersIn,
    AnswersSavedOut,
    AttemptQuestionOut,
    MyExamDetailOut,
    MyExamOut,
    ReviewIn,
    ReviewOut,
    SubmitIn,
)
from app.modules.training.exam_schemas import CategoryBriefOut, ExamSummaryOut
from app.modules.training.practice_router import load_evaluations
from app.modules.training.practice_schemas import PracticeRowOut
from app.modules.training.results_router import SurveyRefOut, load_users, practice_row, survey_ref

router = APIRouter(
    prefix="/training/my-exams", tags=["training"], dependencies=[Depends(require_module_access("training"))]
)


def _assigned(user: User):
    """Kỳ công khai mà người này có trong danh sách thi. Quá hạn thì còn hiện thêm OVERDUE_VISIBLE rồi ẩn."""
    return and_(
        ExamSurvey.kind == ExamKind.THEORY,  # kỳ thực hành do người quản lý chấm, người thi không tự làm
        ExamSurvey.status == ExamStatus.PUBLISHED,
        ExamSurvey.archived_at.is_(None),
        ExamSurvey.candidates.any(User.id == user.id),
        or_(ExamSurvey.due_date.is_(None), ExamSurvey.due_date >= today_vn() - OVERDUE_VISIBLE),
    )


def _visible(user: User):
    """Kỳ được giao, cộng kỳ đang làm dở: kỳ bị xóa vào Lưu trữ giữa chừng thì vẫn cho làm nốt."""
    running = ExamSurvey.id.in_(
        select(ExamAttempt.survey_id).where(ExamAttempt.user_id == user.id, ExamAttempt.submitted_at.is_(None))
    )
    return or_(_assigned(user), running)


def _attempted(user: User):
    return ExamSurvey.id.in_(select(ExamAttempt.survey_id).where(ExamAttempt.user_id == user.id))


def _get_survey(db: Session, survey_id: int, condition) -> ExamSurvey:
    survey = db.query(ExamSurvey).filter(ExamSurvey.id == survey_id, condition).first()
    if survey is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kỳ khảo sát")
    return survey


def _is_assigned(db: Session, survey_id: int, user: User) -> bool:
    return db.query(ExamSurvey.id).filter(ExamSurvey.id == survey_id, _assigned(user)).first() is not None


def _ready_exams(db: Session, survey_ids: list[int]) -> dict[int, list[ExamSummaryOut]]:
    """Đề giao được của từng kỳ: chưa lưu trữ, đủ câu, đủ điểm. Theo id tăng dần."""
    exams = (
        db.query(Exam)
        .filter(Exam.survey_id.in_(survey_ids), Exam.archived_at.is_(None))
        .order_by(Exam.id)
        .all()
    )
    result: dict[int, list[ExamSummaryOut]] = defaultdict(list)
    for summary in exam_service.summaries(db, exams):
        if summary.is_ready:
            result[summary.survey.id].append(summary)
    return result


def _require_attempt(db: Session, survey_id: int, user: User, attempt_no: int | None) -> ExamAttempt:
    """Lượt đang mở trên máy người thi (không nói rõ = lượt gần nhất), đã khóa dòng: 2 lần gửi cùng lúc (tự lưu + nộp
    bài, 2 tab) phải xử lý lần lượt."""
    attempts = service.attempts_of(db, survey_id, user.id)
    if attempt_no is not None:
        attempts = [a for a in attempts if a.attempt_no == attempt_no]
    attempt = service.lock(db, attempts[-1].id) if attempts else None
    if attempt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bạn chưa bắt đầu làm bài thi này")
    return attempt


def _my_exam(
    db: Session, survey: ExamSurvey, attempts: list[ExamAttempt], assigned: bool, ready: list[ExamSummaryOut]
) -> dict:
    """Các trường của MyExamOut. Thông tin đề lấy từ lượt gần nhất (đang làm / vừa làm), chưa làm thì từ đề đầu tiên."""
    best = service.official(attempts)
    latest = attempts[-1] if attempts else None
    shown = exam_service.summaries(db, [latest.exam])[0] if latest else (ready[0] if ready else None)
    return {
        "id": survey.id,
        "code": survey.code,
        "kind": shown.kind if shown else "theory",
        "name": survey.name,
        "category": shown.category if shown else None,
        "question_count": len(latest.question_order) if latest else (shown.question_count if shown else 0),
        "essay_count": shown.essay_count if shown else 0,
        "total_points": shown.total_points if shown else 0,
        "exam_count": len(ready),
        "pass_percent": survey.pass_percent,
        "duration_minutes": survey.duration_minutes,
        "due_date": survey.due_date,
        "is_overdue": survey.is_overdue,
        "is_closed": survey.is_closed,
        "allow_retake": survey.allow_retake,
        "in_progress": any(a.submitted_at is None for a in attempts),
        "result": service.result_out(best) if best else None,
        "attempt_count": len(attempts),
        "can_retake": service.can_retake(survey, attempts, assigned) and bool(ready),
        "review_ends_retake": service.has_retake_right(survey, attempts, assigned) and bool(ready),
        "reviewed": service.is_reviewed(attempts),
    }


def _detail(db: Session, survey: ExamSurvey, user: User) -> MyExamDetailOut:
    attempts = service.attempts_of(db, survey.id, user.id)
    ready = _ready_exams(db, [survey.id])[survey.id]
    out = MyExamDetailOut(
        **_my_exam(db, survey, attempts, _is_assigned(db, survey.id, user), ready),
        attempts=service.finished_out(attempts),
    )
    if out.in_progress:
        attempt = attempts[-1]
        questions = service.questions_of(db, attempt)
        out.attempt_no = attempt.attempt_no
        out.questions = [
            AttemptQuestionOut(id=q.id, content=q.content, type=q.type, options=service.shown_options(attempt, q))
            for q in questions
        ]
        out.answers = service.shown_answers(attempt, questions)
        out.essays = {int(k): v for k, v in (attempt.essay_answers or {}).items()}
        out.remaining_seconds = max(0.0, (attempt.deadline_at - service.utc_now()).total_seconds())
    return out


def _my_attempts(db: Session, user: User) -> dict[int, list[ExamAttempt]]:
    """Mọi lượt của người này theo từng kỳ, cũ trước."""
    result: dict[int, list[ExamAttempt]] = defaultdict(list)
    for attempt in db.query(ExamAttempt).filter(ExamAttempt.user_id == user.id).order_by(ExamAttempt.attempt_no):
        result[attempt.survey_id].append(attempt)
    return result


def _list(db: Session, user: User, surveys: list[ExamSurvey], attempts: dict[int, list[ExamAttempt]]) -> list[MyExamOut]:
    assigned = {i for (i,) in db.query(ExamSurvey.id).filter(_assigned(user))}
    ready = _ready_exams(db, [s.id for s in surveys])
    return [
        MyExamOut(**_my_exam(db, s, attempts.get(s.id, []), s.id in assigned, ready.get(s.id, []))) for s in surveys
    ]


@router.get("", response_model=list[MyExamOut])
def list_my_exams(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Kỳ được giao, kèm tình trạng làm bài, mới nhất trước."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    surveys = (
        db.query(ExamSurvey).filter(_visible(current_user)).order_by(ExamSurvey.created_at.desc(), ExamSurvey.id).all()
    )
    return _list(db, current_user, surveys, _my_attempts(db, current_user))


@router.get("/results", response_model=list[MyExamOut])
def list_my_results(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Mọi kỳ mình đã thi xong, bài nộp gần nhất trước. Kỳ về nháp hay đã lưu trữ thì kết quả vẫn còn ở đây."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    attempts = {k: v for k, v in _my_attempts(db, current_user).items() if service.official(v)}
    surveys = db.query(ExamSurvey).filter(ExamSurvey.id.in_(list(attempts))).all()
    surveys.sort(key=lambda s: max((a.submitted_at, a.id) for a in attempts[s.id] if a.submitted_at), reverse=True)
    return _list(db, current_user, surveys, attempts)


class MyPracticeOut(BaseModel):
    """1 kỳ thực hành mình đã được chấm: lượt tốt nhất + mọi lượt."""

    survey: SurveyRefOut
    category: CategoryBriefOut | None
    row: PracticeRowOut


@router.get("/practice", response_model=list[MyPracticeOut])
def list_my_practice(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Các kỳ thực hành mình đã được chấm (chỉ lượt chấm của chính mình)."""
    surveys = (
        db.query(ExamSurvey)
        .filter(ExamSurvey.id.in_(select(PracticeEvaluation.survey_id).where(PracticeEvaluation.user_id == current_user.id)))
        .order_by(ExamSurvey.id.desc())
        .all()
    )
    evaluations = load_evaluations(db, [s.id for s in surveys])
    users = load_users(db, {current_user.id})
    return [
        MyPracticeOut(
            survey=survey_ref(s),
            category=CategoryBriefOut(id=s.category.id, name=s.category.name) if s.category else None,
            row=practice_row(
                f"user:{current_user.id}",
                [e for e in evaluations[s.id] if e.user_id == current_user.id],
                {c.id: c for c in s.criteria},
                users,
            ),
        )
        for s in surveys
    ]


@router.get("/{survey_id}", response_model=MyExamDetailOut)
def get_my_exam(survey_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Đã từng làm thì luôn xem lại được kết quả của mình, kể cả khi kỳ về nháp hoặc mình đã rời danh sách thi."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    condition = or_(_assigned(current_user), _attempted(current_user))
    return _detail(db, _get_survey(db, survey_id, condition), current_user)


@router.post("/{survey_id}/start", response_model=MyExamDetailOut)
def start_exam(survey_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Bắt đầu tính giờ với 1 đề ngẫu nhiên trong kỳ, hoặc thi lại (đề khác chưa làm; làm hết thì quay vòng). Đang làm
    dở (bấm 2 lần, thiết bị khác) thì trả bài đang có; kỳ chỉ thi 1 lần mà đã làm xong thì trả kết quả."""
    user_id = current_user.id
    service.close_expired(db, ExamAttempt.user_id == user_id)
    exam_service.lock_survey(db, survey_id)
    survey = _get_survey(db, survey_id, or_(_assigned(current_user), _attempted(current_user)))
    attempts = service.attempts_of(db, survey_id, user_id)
    if not attempts and survey.is_overdue:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ khảo sát đã quá hạn")
    if not attempts and survey.is_closed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ khảo sát đang bị khóa, chưa thi được")
    assigned = _is_assigned(db, survey_id, current_user)
    if not attempts or service.can_retake(survey, attempts, assigned):
        if not assigned:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kỳ khảo sát")
        ready = _ready_exams(db, [survey_id])[survey_id]
        exam_id = service.pick_exam([e.id for e in ready], attempts)
        if exam_id is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kỳ khảo sát chưa có đề nào sẵn sàng. Vui lòng liên hệ người phụ trách đào tạo.",
            )
        exam = db.get(Exam, exam_id)
        db.add(service.new_attempt(survey, exam, user_id, list(exam.questions), attempts[-1] if attempts else None))
    db.commit()
    return _detail(db, survey, current_user)


@router.put("/{survey_id}/answers", response_model=AnswersSavedOut)
def save_answers(
    survey_id: int, payload: AnswersIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Tự lưu trong lúc làm: tắt máy, rớt mạng vào lại vẫn còn câu trả lời."""
    attempt = _require_attempt(db, survey_id, current_user, payload.attempt_no)
    if attempt.submitted_at is None and not service.finish_if_expired(db, attempt):
        questions = service.questions_of(db, attempt)
        service.merge_answers(attempt, questions, payload.answers)
        service.merge_essays(attempt, questions, payload.essays)
        service.add_leaves(attempt, payload.leaves)
    finished = attempt.submitted_at is not None
    db.commit()
    return AnswersSavedOut(finished=finished)


@router.post("/{survey_id}/submit", response_model=MyExamDetailOut)
def submit_exam(
    survey_id: int, payload: SubmitIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Nộp bài, dừng thi, hoặc máy người thi tự nộp khi hết giờ. Đã nộp rồi thì trả lại đúng kết quả cũ."""
    attempt = _require_attempt(db, survey_id, current_user, payload.attempt_no)
    if attempt.submitted_at is None and not service.finish_if_expired(db, attempt):
        questions = service.questions_of(db, attempt)
        service.merge_answers(attempt, questions, payload.answers)
        service.merge_essays(attempt, questions, payload.essays)
        service.add_leaves(attempt, payload.leaves)
        if service.utc_now() >= attempt.deadline_at:
            service.finish(attempt, questions, AttemptEnd.TIMED_OUT)
        elif payload.stop:
            service.finish(attempt, questions, AttemptEnd.STOPPED)
        elif missing := len(questions) - service.answered_count(attempt):
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail=f"Còn {missing} câu chưa trả lời, chưa nộp bài được"
            )
        else:
            service.finish(attempt, questions, AttemptEnd.SUBMITTED)
    db.commit()
    return _detail(db, attempt.survey, current_user)


@router.post("/{survey_id}/review", response_model=ReviewOut)
def review_exam(
    survey_id: int, payload: ReviewIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Xem lại bài kèm đáp án đúng - chỗ DUY NHẤT người thi nhận được đáp án. Xem rồi là mất quyền thi lại cả kỳ, nên khi
    còn thi lại được thì phải gửi confirm=true (giao diện đã hiện cảnh báo). POST vì có ghi lại lần xem."""
    user_id = current_user.id
    service.close_expired(db, ExamAttempt.user_id == user_id)
    exam_service.lock_survey(db, survey_id)
    survey = _get_survey(db, survey_id, _attempted(current_user))
    attempts = service.attempts_of(db, survey_id, user_id)
    if any(a.submitted_at is None for a in attempts):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bạn đang làm bài trong kỳ này, nộp bài xong mới xem lại được"
        )
    chosen = [a for a in attempts if payload.attempt_no in (None, a.attempt_no)]
    if not chosen:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy lần thi này")
    # Bài chờ chấm tự luận: chưa có kết quả thì chưa cho xem đáp án (xem rồi là mất quyền thi lại)
    chosen = [a for a in chosen if not service.is_waiting(a)]
    if not chosen:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bài đang chờ chấm tự luận, có kết quả rồi mới xem lại được"
        )
    assigned = _is_assigned(db, survey_id, current_user)
    ready = _ready_exams(db, [survey_id])[survey_id]
    if not payload.confirm and service.has_retake_right(survey, attempts, assigned) and ready:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kỳ này còn thi lại được. Xem lại bài thì sẽ không được thi lại nữa, cần xác nhận trước khi xem.",
        )
    attempt = chosen[-1]
    if attempt.reviewed_at is None:
        attempt.reviewed_at = service.utc_now()
    db.commit()
    return ReviewOut(
        exam=MyExamOut(**_my_exam(db, survey, attempts, assigned, ready)),
        attempts=service.finished_out(attempts),
        attempt_no=attempt.attempt_no,
        result=service.result_out(attempt),
        questions=service.review_questions(db, attempt),
    )
