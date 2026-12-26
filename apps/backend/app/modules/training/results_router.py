"""Kết quả đánh giá: người quản lý xem ai đã làm, đạt hay không. Kết quả của chính mình nằm ở attempt_router.py."""

import enum
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.common.access import require_module_manage
from app.db.session import get_db
from app.models.personnel import Employee, Position, PositionLevel
from app.models.training import Exam, ExamAttempt, ExamStatus, exam_candidates
from app.models.user import User
from app.modules.training import attempt_service, exam_service
from app.modules.training.attempt_schemas import AttemptOut, AttemptResultOut
from app.modules.training.exam_schemas import CandidateOut, ExamSummaryOut

router = APIRouter(
    prefix="/training/results",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training"))],
)

# Đề đang công khai, cộng đề đã về nháp / đã vào Lưu trữ nhưng có người làm rồi (kết quả không được biến mất)
HAS_RESULTS = or_(
    and_(Exam.status == ExamStatus.PUBLISHED, Exam.archived_at.is_(None)), Exam.id.in_(select(ExamAttempt.exam_id))
)


class Outcome(str, enum.Enum):
    PASSED = "passed"
    FAILED = "failed"
    IN_PROGRESS = "in_progress"  # đang làm lượt đầu
    NOT_STARTED = "not_started"


class ResultFilters:
    """Bộ lọc theo NGƯỜI THI, dùng chung cho danh sách đề và danh sách người trong đề để số liệu luôn khớp nhau."""

    def __init__(
        self,
        user_id: int | None = None,
        department_id: int | None = None,
        position_id: int | None = None,
        level: PositionLevel | None = None,
        outcome: Outcome | None = None,
    ):
        self.outcome = outcome
        self.conditions = []
        if user_id is not None:
            self.conditions.append(User.id == user_id)
        if department_id is not None:
            self.conditions.append(User.employee.has(Employee.department_id == department_id))
        if position_id is not None:
            self.conditions.append(User.employee.has(Employee.position_id == position_id))
        if level is not None:
            self.conditions.append(User.employee.has(Employee.position.has(Position.level == level)))

    @property
    def active(self) -> bool:
        return bool(self.conditions) or self.outcome is not None

    def user_ids(self, db: Session) -> set[int] | None:
        """None = không lọc theo người."""
        return {i for (i,) in db.query(User.id).filter(*self.conditions)} if self.conditions else None


class ExamResultSummaryOut(BaseModel):
    exam: ExamSummaryOut
    # Người trong danh sách thi + người đã làm rồi mới bị bỏ khỏi danh sách; đang lọc thì chỉ đếm người khớp bộ lọc
    total: int
    in_progress: int
    passed: int
    failed: int


class AttemptRowOut(AttemptOut):
    leave_count: int


class ExamResultRowOut(BaseModel):
    user: CandidateOut
    outcome: Outcome
    # Kết quả chính thức (lượt điểm cao nhất)
    result: AttemptResultOut | None
    # Các lượt đã làm xong, cũ trước
    attempts: list[AttemptRowOut]
    # Đang làm thêm 1 lượt nữa
    retaking: bool


def _load_attempts(db: Session, exam_ids: list[int]) -> dict[tuple[int, int], list[ExamAttempt]]:
    result: dict[tuple[int, int], list[ExamAttempt]] = defaultdict(list)
    for attempt in (
        db.query(ExamAttempt).filter(ExamAttempt.exam_id.in_(exam_ids)).order_by(ExamAttempt.attempt_no)
    ):
        result[attempt.exam_id, attempt.user_id].append(attempt)
    return result


def _outcome(attempts: list[ExamAttempt]) -> Outcome:
    best = attempt_service.official(attempts)
    if best is not None:
        return Outcome.PASSED if best.passed else Outcome.FAILED
    return Outcome.IN_PROGRESS if attempts else Outcome.NOT_STARTED


def _people(
    db: Session, exam_ids: list[int], attempts: dict[tuple[int, int], list[ExamAttempt]], filters: ResultFilters
) -> dict[int, dict[int, Outcome]]:
    """{đề: {người thi: kết quả}} sau khi lọc."""
    pairs = {tuple(r) for r in db.execute(select(exam_candidates).where(exam_candidates.c.exam_id.in_(exam_ids)))}
    pairs |= set(attempts)
    allowed = filters.user_ids(db)
    result: dict[int, dict[int, Outcome]] = defaultdict(dict)
    for exam_id, user_id in pairs:
        if allowed is not None and user_id not in allowed:
            continue
        outcome = _outcome(attempts.get((exam_id, user_id), []))
        if filters.outcome in (None, outcome):
            result[exam_id][user_id] = outcome
    return result


@router.get("", response_model=list[ExamResultSummaryOut])
def list_results(
    search: str | None = Query(None, max_length=200),
    category_id: int | None = None,
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
):
    attempt_service.close_expired(db)
    query = db.query(Exam).filter(HAS_RESULTS, *exam_service.search_conditions(search))
    if category_id is not None:
        query = query.filter(Exam.category_id == category_id)
    exams = query.order_by(Exam.created_at.desc(), Exam.id).all()
    ids = [e.id for e in exams]
    people = _people(db, ids, _load_attempts(db, ids), filters)
    if filters.active:
        exams = [e for e in exams if people[e.id]]
    result = []
    for summary in exam_service.summaries(db, exams):
        outcomes = list(people[summary.id].values())
        result.append(
            ExamResultSummaryOut(
                exam=summary,
                total=len(outcomes),
                in_progress=outcomes.count(Outcome.IN_PROGRESS),
                passed=outcomes.count(Outcome.PASSED),
                failed=outcomes.count(Outcome.FAILED),
            )
        )
    return result


@router.get("/people", response_model=list[CandidateOut])
def list_people(db: Session = Depends(get_db)):
    """Mọi người có mặt trong trang kết quả, để dựng bộ lọc (tên, cơ sở / phòng ban, chức danh, Zei Level)."""
    exam_ids = select(Exam.id).where(HAS_RESULTS)
    users = (
        db.query(User)
        .options(*exam_service.with_profile())
        .filter(
            or_(
                User.id.in_(select(exam_candidates.c.user_id).where(exam_candidates.c.exam_id.in_(exam_ids))),
                User.id.in_(select(ExamAttempt.user_id)),
            )
        )
    )
    return exam_service.sort_people(users)


@router.get("/{exam_id}", response_model=list[ExamResultRowOut])
def get_exam_results(exam_id: int, filters: ResultFilters = Depends(), db: Session = Depends(get_db)):
    """Mỗi người 1 dòng: đã làm (% cao trước), đang làm, chưa làm."""
    attempt_service.close_expired(db, ExamAttempt.exam_id == exam_id)
    if db.query(Exam.id).filter(Exam.id == exam_id, HAS_RESULTS).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kết quả của đề thi này")
    attempts = _load_attempts(db, [exam_id])
    outcomes = _people(db, [exam_id], attempts, filters)[exam_id]
    users = db.query(User).options(*exam_service.with_profile()).filter(User.id.in_(list(outcomes)))
    rows = []
    for user in users:
        mine = attempts.get((exam_id, user.id), [])
        best = attempt_service.official(mine)
        rows.append(
            ExamResultRowOut(
                user=exam_service.candidate_out(user),
                outcome=outcomes[user.id],
                result=attempt_service.result_out(best) if best else None,
                attempts=[
                    AttemptRowOut(**out.model_dump(), leave_count=attempt.leave_count)
                    for out, attempt in zip(
                        attempt_service.finished_out(mine), [a for a in mine if a.submitted_at], strict=True
                    )
                ],
                retaking=best is not None and mine[-1].submitted_at is None,
            )
        )
    order = {Outcome.PASSED: 0, Outcome.FAILED: 0, Outcome.IN_PROGRESS: 1, Outcome.NOT_STARTED: 2}
    rows.sort(
        key=lambda r: (
            order[r.outcome],
            -r.result.percent if r.result else 0,
            (r.user.full_name or r.user.username).casefold(),
        )
    )
    return rows
