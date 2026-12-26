"""Phần của người thi: đề được giao, làm bài, kết quả của chính mình. KHÔNG trả đáp án đúng ở router này."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common.access import require_module_access
from app.common.dates import today_vn
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.training import OVERDUE_VISIBLE, AttemptEnd, Exam, ExamAttempt, ExamQuestion, ExamStatus
from app.models.user import User
from app.modules.training import attempt_service as service
from app.modules.training import exam_service
from app.modules.training.attempt_schemas import (
    AnswersIn,
    AnswersSavedOut,
    AttemptQuestionOut,
    MyExamDetailOut,
    MyExamOut,
    SubmitIn,
)

router = APIRouter(
    prefix="/training/my-exams", tags=["training"], dependencies=[Depends(require_module_access("training"))]
)

SUMMARY_FIELDS = set(MyExamOut.model_fields) - {"in_progress", "result"}


def _assigned(user: User):
    """Đề công khai mà người này có trong danh sách thi. Quá hạn thì còn hiện thêm OVERDUE_VISIBLE rồi ẩn."""
    return and_(
        Exam.status == ExamStatus.PUBLISHED,
        Exam.candidates.any(User.id == user.id),
        or_(Exam.due_date.is_(None), Exam.due_date >= today_vn() - OVERDUE_VISIBLE),
    )


def _visible(user: User):
    """Đề được giao, cộng đề đang làm dở: quản lý chuyển về nháp giữa chừng thì vẫn cho làm nốt."""
    running = Exam.id.in_(
        select(ExamAttempt.exam_id).where(ExamAttempt.user_id == user.id, ExamAttempt.submitted_at.is_(None))
    )
    return or_(_assigned(user), running)


def _get_exam(db: Session, exam_id: int, condition) -> Exam:
    exam = db.query(Exam).filter(Exam.id == exam_id, condition).first()
    if exam is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đề thi")
    return exam


def _find_attempt(db: Session, exam_id: int, user: User) -> ExamAttempt | None:
    return db.query(ExamAttempt).filter(ExamAttempt.exam_id == exam_id, ExamAttempt.user_id == user.id).first()


def _require_attempt(db: Session, exam_id: int, user: User) -> ExamAttempt:
    """Bài làm, đã khóa dòng: 2 lần gửi cùng lúc (tự lưu + nộp bài, 2 tab) phải xử lý lần lượt."""
    attempt = _find_attempt(db, exam_id, user)
    if attempt is not None:
        attempt = service.lock(db, attempt.id)
    if attempt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bạn chưa bắt đầu làm bài thi này")
    return attempt


def _detail(db: Session, exam: Exam, attempt: ExamAttempt | None) -> MyExamDetailOut:
    out = MyExamDetailOut(**exam_service.summaries(db, [exam])[0].model_dump(include=SUMMARY_FIELDS))
    if attempt is None:
        return out
    out.result = service.result_out(attempt)
    if out.result is None:
        out.in_progress = True
        out.questions = [
            AttemptQuestionOut(id=q.id, content=q.content, type=q.type, options=[o["content"] for o in q.options])
            for q in service.questions_of(db, attempt)
        ]
        out.answers = {int(k): v for k, v in attempt.answers.items()}
        out.remaining_seconds = max(0.0, (attempt.deadline_at - service.utc_now()).total_seconds())
    return out


@router.get("", response_model=list[MyExamOut])
def list_my_exams(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Đề được giao, kèm tình trạng làm bài, mới nhất trước."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    exams = db.query(Exam).filter(_visible(current_user)).order_by(Exam.created_at.desc(), Exam.id).all()
    attempts = {
        a.exam_id: a
        for a in db.query(ExamAttempt).filter(
            ExamAttempt.user_id == current_user.id, ExamAttempt.exam_id.in_([e.id for e in exams])
        )
    }
    result = []
    for summary in exam_service.summaries(db, exams):
        attempt = attempts.get(summary.id)
        done = service.result_out(attempt) if attempt else None
        result.append(
            MyExamOut(
                **summary.model_dump(include=SUMMARY_FIELDS),
                in_progress=attempt is not None and done is None,
                result=done,
            )
        )
    return result


@router.get("/results", response_model=list[MyExamOut])
def list_my_results(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Mọi đề mình đã thi xong, bài nộp gần nhất trước. Đề về nháp thì kết quả vẫn còn ở đây."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    attempts = (
        db.query(ExamAttempt)
        .filter(ExamAttempt.user_id == current_user.id, ExamAttempt.submitted_at.is_not(None))
        .order_by(ExamAttempt.submitted_at.desc(), ExamAttempt.id.desc())
        .all()
    )
    summaries = {s.id: s for s in exam_service.summaries(db, [a.exam for a in attempts])}
    return [
        MyExamOut(**summaries[a.exam_id].model_dump(include=SUMMARY_FIELDS), result=service.result_out(a))
        for a in attempts
    ]


@router.get("/{exam_id}", response_model=MyExamDetailOut)
def get_my_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Đã từng làm thì luôn xem lại được kết quả của mình, kể cả khi đề về nháp hoặc mình đã rời danh sách thi."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    attempt = _find_attempt(db, exam_id, current_user)
    exam = attempt.exam if attempt else _get_exam(db, exam_id, _assigned(current_user))
    return _detail(db, exam, attempt)


@router.post("/{exam_id}/start", response_model=MyExamDetailOut)
def start_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Bắt đầu tính giờ. Đã bắt đầu rồi (bấm 2 lần, thiết bị khác) thì trả bài đang có, không tạo lượt mới."""
    service.close_expired(db, ExamAttempt.user_id == current_user.id)
    attempt = _find_attempt(db, exam_id, current_user)
    if attempt is None:
        exam = _get_exam(db, exam_id, _assigned(current_user))
        if exam.is_overdue:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kỳ thi đã quá hạn")
        question_ids = [i for (i,) in db.query(ExamQuestion.id).filter(ExamQuestion.exam_id == exam_id)]
        attempt = service.new_attempt(exam_id, current_user.id, question_ids, exam.duration_minutes)
        db.add(attempt)
        try:
            db.commit()
        except IntegrityError:
            # Lần bấm kia vừa tạo xong
            db.rollback()
            attempt = _require_attempt(db, exam_id, current_user)
    return _detail(db, attempt.exam, attempt)


@router.put("/{exam_id}/answers", response_model=AnswersSavedOut)
def save_answers(
    exam_id: int, payload: AnswersIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Tự lưu trong lúc làm: tắt máy, rớt mạng vào lại vẫn còn câu trả lời."""
    attempt = _require_attempt(db, exam_id, current_user)
    if attempt.submitted_at is None and not service.finish_if_expired(db, attempt):
        service.merge_answers(attempt, service.questions_of(db, attempt), payload.answers)
    finished = attempt.submitted_at is not None
    db.commit()
    return AnswersSavedOut(finished=finished)


@router.post("/{exam_id}/submit", response_model=MyExamDetailOut)
def submit_exam(
    exam_id: int, payload: SubmitIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Nộp bài, dừng thi, hoặc máy người thi tự nộp khi hết giờ. Đã nộp rồi thì trả lại đúng kết quả cũ."""
    attempt = _require_attempt(db, exam_id, current_user)
    if attempt.submitted_at is None and not service.finish_if_expired(db, attempt):
        questions = service.questions_of(db, attempt)
        service.merge_answers(attempt, questions, payload.answers)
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
    return _detail(db, attempt.exam, attempt)
