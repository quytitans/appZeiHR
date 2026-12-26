"""Phần của người thi: đề được giao, làm bài, kết quả của chính mình. KHÔNG trả đáp án đúng ở router này, trừ
review_exam (xem lại bài đã nộp)."""

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.common.access import require_module_access
from app.common.dates import today_vn
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.training import OVERDUE_VISIBLE, AttemptEnd, Exam, ExamAttempt, ExamStatus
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
from app.modules.training.exam_schemas import ExamSummaryOut

router = APIRouter(
    prefix="/training/my-exams", tags=["training"], dependencies=[Depends(require_module_access("training"))]
)

SUMMARY_FIELDS = set(MyExamOut.model_fields) & set(ExamSummaryOut.model_fields)


def _assigned(user: User):
    """Đề công khai mà người này có trong danh sách thi. Quá hạn thì còn hiện thêm OVERDUE_VISIBLE rồi ẩn."""
    return and_(
        Exam.status == ExamStatus.PUBLISHED,
        Exam.archived_at.is_(None),
        Exam.candidates.any(User.id == user.id),
        or_(Exam.due_date.is_(None), Exam.due_date >= today_vn() - OVERDUE_VISIBLE),
    )


def _visible(user: User):
    """Đề được giao, cộng đề đang làm dở: đề bị xóa vào Lưu trữ giữa chừng thì vẫn cho làm nốt."""
    running = Exam.id.in_(
        select(ExamAttempt.exam_id).where(ExamAttempt.user_id == user.id, ExamAttempt.submitted_at.is_(None))
    )
    return or_(_assigned(user), running)


def _attempted(user: User):
    return Exam.id.in_(select(ExamAttempt.exam_id).where(ExamAttempt.user_id == user.id))


def _get_exam(db: Session, exam_id: int, condition) -> Exam:
    exam = db.query(Exam).filter(Exam.id == exam_id, condition).first()
    if exam is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đề thi")
    return exam


def _is_assigned(db: Session, exam_id: int, user: User) -> bool:
    return db.query(Exam.id).filter(Exam.id == exam_id, _assigned(user)).first() is not None


def _require_attempt(db: Session, exam_id: int, user: User, attempt_no: int | None) -> ExamAttempt:
    """Lượt đang mở trên máy người thi (không nói rõ = lượt gần nhất), đã khóa dòng: 2 lần gửi cùng lúc (tự lưu + nộp
    bài, 2 tab) phải xử lý lần lượt."""
    attempts = service.attempts_of(db, exam_id, user.id)
    if attempt_no is not None:
        attempts = [a for a in attempts if a.attempt_no == attempt_no]
    attempt = service.lock(db, attempts[-1].id) if attempts else None
    if attempt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bạn chưa bắt đầu làm bài thi này")
    return attempt


def _my_exam(summary: ExamSummaryOut, exam: Exam, attempts: list[ExamAttempt], assigned: bool) -> dict:
    """Các trường của MyExamOut."""
    best = service.official(attempts)
    return {
        **summary.model_dump(include=SUMMARY_FIELDS),
        "in_progress": any(a.submitted_at is None for a in attempts),
        "result": service.result_out(best) if best else None,
        "attempt_count": len(attempts),
        "can_retake": service.can_retake(exam, attempts, assigned),
        "reviewed": service.is_reviewed(attempts),
    }


def _detail(db: Session, exam: Exam, user: User) -> MyExamDetailOut:
    attempts = service.attempts_of(db, exam.id, user.id)
    out = MyExamDetailOut(
        **_my_exam(exam_service.summaries(db, [exam])[0], exam, attempts, _is_assigned(db, exam.id, user)),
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
        out.remaining_seconds = max(0.0, (attempt.deadline_at - service.utc_now()).total_seconds())
    return out


def _my_attempts(db: Session, user: User) -> dict[int, list[ExamAttempt]]:
    """Mọi lượt của người này theo từng đề, cũ trước."""
    result: dict[int, list[ExamAttempt]] = defaultdict(list)
    for attempt in db.query(ExamAttempt).filter(ExamAttempt.user_id == user.id).order_by(ExamAttempt.attempt_no):
        result[attempt.exam_id].append(attempt)
    return result


@router.get("", response_model=list[MyExamOut])
def list_my_exams(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Đề được giao, kèm tình trạng làm bài, mới nhất trước."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    exams = db.query(Exam).filter(_visible(current_user)).order_by(Exam.created_at.desc(), Exam.id).all()
    assigned = {i for (i,) in db.query(Exam.id).filter(_assigned(current_user))}
    attempts = _my_attempts(db, current_user)
    return [
        MyExamOut(**_my_exam(summary, exam, attempts.get(exam.id, []), exam.id in assigned))
        for exam, summary in zip(exams, exam_service.summaries(db, exams), strict=True)
    ]


@router.get("/results", response_model=list[MyExamOut])
def list_my_results(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Mọi đề mình đã thi xong, bài nộp gần nhất trước. Đề về nháp hay đã lưu trữ thì kết quả vẫn còn ở đây."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    attempts = {k: v for k, v in _my_attempts(db, current_user).items() if service.official(v)}
    exams = db.query(Exam).filter(Exam.id.in_(list(attempts))).all()
    exams.sort(key=lambda e: max((a.submitted_at, a.id) for a in attempts[e.id] if a.submitted_at), reverse=True)
    assigned = {i for (i,) in db.query(Exam.id).filter(_assigned(current_user))}
    return [
        MyExamOut(**_my_exam(summary, exam, attempts[exam.id], exam.id in assigned))
        for exam, summary in zip(exams, exam_service.summaries(db, exams), strict=True)
    ]


@router.get("/{exam_id}", response_model=MyExamDetailOut)
def get_my_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Đã từng làm thì luôn xem lại được kết quả của mình, kể cả khi đề về nháp hoặc mình đã rời danh sách thi."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    return _detail(db, _get_exam(db, exam_id, or_(_assigned(current_user), _attempted(current_user))), current_user)


@router.post("/{exam_id}/start", response_model=MyExamDetailOut)
def start_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Bắt đầu tính giờ, hoặc thi lại nếu đề cho phép. Đang làm dở (bấm 2 lần, thiết bị khác) thì trả bài đang có;
    đề chỉ thi 1 lần mà đã làm xong thì trả kết quả, không tạo lượt mới."""
    user_id = current_user.id
    service.close_expired(db, ExamAttempt.user_id == user_id)
    exam_service.lock_exam(db, exam_id)
    exam = _get_exam(db, exam_id, or_(_assigned(current_user), _attempted(current_user)))
    attempts = service.attempts_of(db, exam_id, user_id)
    if not attempts and exam.is_overdue:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ thi đã quá hạn")
    if not attempts or service.can_retake(exam, attempts, _is_assigned(db, exam_id, current_user)):
        db.add(service.new_attempt(exam, user_id, list(exam.questions), attempts[-1] if attempts else None))
    db.commit()
    return _detail(db, exam, current_user)


@router.put("/{exam_id}/answers", response_model=AnswersSavedOut)
def save_answers(
    exam_id: int, payload: AnswersIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Tự lưu trong lúc làm: tắt máy, rớt mạng vào lại vẫn còn câu trả lời."""
    attempt = _require_attempt(db, exam_id, current_user, payload.attempt_no)
    if attempt.submitted_at is None and not service.finish_if_expired(db, attempt):
        service.merge_answers(attempt, service.questions_of(db, attempt), payload.answers)
        service.add_leaves(attempt, payload.leaves)
    finished = attempt.submitted_at is not None
    db.commit()
    return AnswersSavedOut(finished=finished)


@router.post("/{exam_id}/submit", response_model=MyExamDetailOut)
def submit_exam(
    exam_id: int, payload: SubmitIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Nộp bài, dừng thi, hoặc máy người thi tự nộp khi hết giờ. Đã nộp rồi thì trả lại đúng kết quả cũ."""
    attempt = _require_attempt(db, exam_id, current_user, payload.attempt_no)
    if attempt.submitted_at is None and not service.finish_if_expired(db, attempt):
        questions = service.questions_of(db, attempt)
        service.merge_answers(attempt, questions, payload.answers)
        service.add_leaves(attempt, payload.leaves)
        if service.utc_now() >= attempt.deadline_at:
            service.finish(attempt, questions, AttemptEnd.TIMED_OUT)
        elif payload.stop:
            service.finish(attempt, questions, AttemptEnd.STOPPED)
        elif missing := len(questions) - len(attempt.answers):
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail=f"Còn {missing} câu chưa trả lời, chưa nộp bài được"
            )
        else:
            service.finish(attempt, questions, AttemptEnd.SUBMITTED)
    db.commit()
    return _detail(db, attempt.exam, current_user)


@router.post("/{exam_id}/review", response_model=ReviewOut)
def review_exam(
    exam_id: int, payload: ReviewIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Xem lại bài kèm đáp án đúng - chỗ DUY NHẤT người thi nhận được đáp án. Xem rồi là mất quyền thi lại, nên khi còn
    thi lại được thì phải gửi confirm=true (giao diện đã hiện cảnh báo). POST vì có ghi lại lần xem."""
    user_id = current_user.id
    service.close_expired(db, ExamAttempt.user_id == user_id)
    exam_service.lock_exam(db, exam_id)
    exam = _get_exam(db, exam_id, _attempted(current_user))
    attempts = service.attempts_of(db, exam_id, user_id)
    if any(a.submitted_at is None for a in attempts):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bạn đang làm bài thi này, nộp bài xong mới xem lại được"
        )
    chosen = [a for a in attempts if payload.attempt_no in (None, a.attempt_no)]
    if not chosen:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy lần thi này")
    if not payload.confirm and service.can_retake(exam, attempts, _is_assigned(db, exam_id, current_user)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Đề này còn thi lại được. Xem lại bài thì sẽ không được thi lại nữa, cần xác nhận trước khi xem.",
        )
    attempt = chosen[-1]
    if attempt.reviewed_at is None:
        attempt.reviewed_at = service.utc_now()
    db.commit()
    return ReviewOut(
        exam=MyExamOut(
            **_my_exam(exam_service.summaries(db, [exam])[0], exam, attempts, _is_assigned(db, exam_id, current_user))
        ),
        attempts=service.finished_out(attempts),
        attempt_no=attempt.attempt_no,
        result=service.result_out(attempt),
        questions=service.review_questions(db, attempt),
    )
