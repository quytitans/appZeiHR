"""Kết quả đánh giá: người quản lý xem ai đã làm, đạt hay không. Kết quả của chính mình nằm ở attempt_router.py."""

import enum
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.common.access import require_module_manage
from app.db.session import get_db
from app.models.training import Exam, ExamAttempt, ExamStatus, exam_candidates
from app.models.user import User
from app.modules.training import attempt_service, exam_service
from app.modules.training.attempt_schemas import AttemptResultOut
from app.modules.training.exam_schemas import CandidateOut, ExamSummaryOut

router = APIRouter(
    prefix="/training/results",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training"))],
)

# Đề đang công khai, cộng đề đã về nháp nhưng có người làm rồi (kết quả không được biến mất)
HAS_RESULTS = or_(Exam.status == ExamStatus.PUBLISHED, Exam.id.in_(select(ExamAttempt.exam_id)))


class ExamResultSummaryOut(BaseModel):
    exam: ExamSummaryOut
    # Người trong danh sách thi + người đã làm rồi mới bị bỏ khỏi danh sách
    total: int
    in_progress: int
    passed: int
    failed: int


class AttemptState(str, enum.Enum):
    NOT_STARTED = "not_started"
    IN_PROGRESS = "in_progress"
    DONE = "done"


class ExamResultRowOut(BaseModel):
    user: CandidateOut
    state: AttemptState
    result: AttemptResultOut | None


@router.get("", response_model=list[ExamResultSummaryOut])
def list_results(db: Session = Depends(get_db)):
    attempt_service.close_expired(db)
    exams = db.query(Exam).filter(HAS_RESULTS).order_by(Exam.created_at.desc(), Exam.id).all()
    ids = [e.id for e in exams]
    people: dict[int, set[int]] = defaultdict(set)
    for exam_id, user_id in db.execute(select(exam_candidates).where(exam_candidates.c.exam_id.in_(ids))):
        people[exam_id].add(user_id)
    states: dict[int, list[bool | None]] = defaultdict(list)  # None = đang làm
    rows = db.query(ExamAttempt.exam_id, ExamAttempt.user_id, ExamAttempt.passed).filter(ExamAttempt.exam_id.in_(ids))
    for exam_id, user_id, passed in rows:
        people[exam_id].add(user_id)
        states[exam_id].append(passed)
    return [
        ExamResultSummaryOut(
            exam=summary,
            total=len(people[summary.id]),
            in_progress=sum(p is None for p in states[summary.id]),
            passed=sum(p is True for p in states[summary.id]),
            failed=sum(p is False for p in states[summary.id]),
        )
        for summary in exam_service.summaries(db, exams)
    ]


@router.get("/{exam_id}", response_model=list[ExamResultRowOut])
def get_exam_results(exam_id: int, db: Session = Depends(get_db)):
    """Mỗi người 1 dòng: đã làm (% cao trước), đang làm, chưa làm."""
    attempt_service.close_expired(db, ExamAttempt.exam_id == exam_id)
    if db.query(Exam.id).filter(Exam.id == exam_id, HAS_RESULTS).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kết quả của đề thi này")
    attempts = {a.user_id: a for a in db.query(ExamAttempt).filter(ExamAttempt.exam_id == exam_id)}
    users = (
        db.query(User)
        .options(*exam_service.with_profile())
        .filter(
            or_(
                User.id.in_(select(exam_candidates.c.user_id).where(exam_candidates.c.exam_id == exam_id)),
                User.id.in_(list(attempts)),
            )
        )
    )
    rows = []
    for user in users:
        attempt = attempts.get(user.id)
        result = attempt_service.result_out(attempt) if attempt else None
        state = AttemptState.DONE if result else AttemptState.IN_PROGRESS if attempt else AttemptState.NOT_STARTED
        rows.append(ExamResultRowOut(user=exam_service.candidate_out(user), state=state, result=result))
    order = [AttemptState.DONE, AttemptState.IN_PROGRESS, AttemptState.NOT_STARTED]
    rows.sort(
        key=lambda r: (
            order.index(r.state),
            -r.result.percent if r.result else 0,
            (r.user.full_name or r.user.username).casefold(),
        )
    )
    return rows
