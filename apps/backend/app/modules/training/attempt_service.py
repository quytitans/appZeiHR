"""Làm bài thi: bắt đầu, lưu câu trả lời, chấm điểm. Giờ thi do máy chủ giữ."""

import random
from datetime import datetime, timedelta, timezone
from decimal import ROUND_DOWN, Decimal

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.training import AttemptEnd, ExamAttempt, ExamQuestion, QuestionType
from app.modules.training.attempt_schemas import AttemptResultOut

# Hết giờ thì máy người thi tự nộp; chừa thời gian cho lần gửi cuối đi qua mạng chậm. Quá mức này chỉ chấm câu đã lưu.
SUBMIT_GRACE = timedelta(seconds=15)


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def new_attempt(exam_id: int, user_id: int, question_ids: list[int], minutes: int) -> ExamAttempt:
    now = utc_now()
    return ExamAttempt(
        exam_id=exam_id,
        user_id=user_id,
        started_at=now,
        deadline_at=now + timedelta(minutes=minutes),
        question_order=random.sample(question_ids, len(question_ids)),
        answers={},
    )


def questions_of(db: Session, attempt: ExamAttempt) -> list[ExamQuestion]:
    """Câu hỏi theo thứ tự riêng của người thi."""
    by_id = {q.id: q for q in db.query(ExamQuestion).filter(ExamQuestion.id.in_(attempt.question_order))}
    return [by_id[i] for i in attempt.question_order if i in by_id]


def merge_answers(attempt: ExamAttempt, questions: list[ExamQuestion], incoming: dict[int, list[int]]) -> None:
    by_id = {q.id: q for q in questions}
    answers = dict(attempt.answers)
    for question_id, chosen in incoming.items():
        question = by_id.get(question_id)
        picked = sorted(set(chosen))
        if (
            question is None
            or any(not 0 <= i < len(question.options) for i in picked)
            or (len(picked) > 1 and question.type is not QuestionType.MULTIPLE)
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Câu trả lời không hợp lệ. Vui lòng tải lại trang."
            )
        if picked:
            answers[str(question_id)] = picked
        else:
            answers.pop(str(question_id), None)
    attempt.answers = answers


def is_correct(question: ExamQuestion, chosen: list[int] | None) -> bool:
    """Câu nhiều đáp án phải chọn đủ và đúng hết mới tính, không có điểm từng phần."""
    return bool(chosen) and set(chosen) == {i for i, o in enumerate(question.options) if o["is_correct"]}


def finish(attempt: ExamAttempt, questions: list[ExamQuestion], reason: AttemptEnd) -> None:
    """Chấm và chốt kết quả. Dừng thi = giấy trắng: 0 điểm, câu đã chọn vẫn giữ trong answers để tra lại."""
    correct = (
        []
        if reason is AttemptEnd.STOPPED
        else [q for q in questions if is_correct(q, attempt.answers.get(str(q.id)))]
    )
    attempt.end_reason = reason
    attempt.submitted_at = attempt.deadline_at if reason is AttemptEnd.TIMED_OUT else utc_now()
    attempt.correct_count = len(correct)
    attempt.score = sum((q.points or Decimal(0) for q in correct), Decimal(0))
    attempt.total_points = sum((q.points or Decimal(0) for q in questions), Decimal(0))
    attempt.pass_percent = attempt.exam.pass_percent
    attempt.passed = attempt.total_points > 0 and attempt.score * 100 >= attempt.pass_percent * attempt.total_points


def finish_if_expired(db: Session, attempt: ExamAttempt) -> bool:
    """Người thi tắt máy, rớt mạng tới hết giờ -> chấm các câu đã lưu. True = vừa chốt (chưa commit)."""
    if attempt.submitted_at is not None or utc_now() <= attempt.deadline_at + SUBMIT_GRACE:
        return False
    finish(attempt, questions_of(db, attempt), AttemptEnd.TIMED_OUT)
    return True


def lock(db: Session, attempt_id: int) -> ExamAttempt | None:
    """Khóa theo khóa chính của dòng ĐÃ CÓ. Đừng khóa theo (exam_id, user_id) khi chưa chắc có dòng: MySQL sẽ khóa
    cả khoảng trống, nhiều người bắt đầu cùng lúc là khóa chéo nhau (deadlock)."""
    return (
        db.query(ExamAttempt)
        .filter(ExamAttempt.id == attempt_id)
        .populate_existing()
        .with_for_update(of=ExamAttempt)
        .first()
    )


def close_expired(db: Session, *conditions) -> None:
    """Chốt các bài đã hết giờ mà máy người thi không tự nộp được. Gọi trước khi đọc danh sách / kết quả."""
    expired = (
        db.query(ExamAttempt.id)
        .filter(ExamAttempt.submitted_at.is_(None), ExamAttempt.deadline_at < utc_now() - SUBMIT_GRACE, *conditions)
        .all()
    )
    for (attempt_id,) in expired:
        attempt = lock(db, attempt_id)
        if attempt is not None:
            finish_if_expired(db, attempt)
        db.commit()


def result_out(attempt: ExamAttempt) -> AttemptResultOut | None:
    if attempt.submitted_at is None:
        return None
    percent = attempt.score * 100 / attempt.total_points if attempt.total_points else Decimal(0)
    return AttemptResultOut(
        end_reason=attempt.end_reason,
        percent=float(percent.quantize(Decimal("0.1"), rounding=ROUND_DOWN)),
        correct_count=attempt.correct_count,
        question_count=len(attempt.question_order),
        score=float(attempt.score),
        total_points=float(attempt.total_points),
        pass_percent=attempt.pass_percent,
        passed=attempt.passed,
        submitted_at=attempt.submitted_at,
        seconds_used=int((attempt.submitted_at - attempt.started_at).total_seconds()),
    )
