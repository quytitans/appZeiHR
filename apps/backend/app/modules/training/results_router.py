"""Kết quả đánh giá theo KỲ KHẢO SÁT: người quản lý xem ai đã làm, đạt hay không (mỗi người 1 kết quả = lượt có % cao
nhất trong kỳ, mỗi lượt có thể là 1 đề khác). Kỳ thực hành: mỗi người được chấm 1 dòng, lượt chấm tốt nhất.
Kết quả của chính mình nằm ở attempt_router.py."""

import enum
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.common import excel
from app.common.access import require_module_manage
from app.common.dates import VN_TIMEZONE, today_vn
from app.db.session import get_db
from app.models.personnel import Employee, Position, PositionLevel
from app.models.training import ExamAttempt, ExamKind, ExamStatus, ExamSurvey, PracticeEvaluation, exam_survey_candidates
from app.models.user import User
from app.modules.training import attempt_service, exam_service, results_export
from app.modules.training.attempt_schemas import AttemptOut, AttemptResultOut
from app.modules.training.exam_schemas import CandidateOut, SurveySummaryOut
from app.modules.training.practice_router import best_of, evaluation_out, load_evaluations, person_key
from app.modules.training.practice_schemas import PracticeRowOut

router = APIRouter(
    prefix="/training/results",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training"))],
)

# Kỳ đang công khai, cộng kỳ đã về nháp / đã vào Lưu trữ nhưng có người làm rồi (kết quả không được biến mất)
HAS_RESULTS = or_(
    and_(ExamSurvey.status == ExamStatus.PUBLISHED, ExamSurvey.archived_at.is_(None)),
    ExamSurvey.id.in_(select(ExamAttempt.survey_id)),
    ExamSurvey.id.in_(select(PracticeEvaluation.survey_id)),
)
# Đối tượng hiện trên thẻ kết quả: tối đa bấy nhiêu tên mỗi loại (giao diện tự ghi "+N")
AUDIENCE_LIMIT = 20


class Outcome(str, enum.Enum):
    PASSED = "passed"
    FAILED = "failed"
    IN_PROGRESS = "in_progress"  # đang làm lượt đầu
    NOT_STARTED = "not_started"


class ResultFilters:
    """Bộ lọc theo NGƯỜI THI, dùng chung cho danh sách kỳ và danh sách người trong kỳ để số liệu luôn khớp nhau."""

    def __init__(
        self,
        user_id: int | None = None,
        department_id: int | None = None,
        position_id: int | None = None,
        level: PositionLevel | None = None,
        outcome: Outcome | None = None,
    ):
        self.outcome = outcome
        self.user_id = user_id
        self.department_id = department_id
        # Lọc theo thuộc tính chỉ tài khoản mới có (người nhập tay ở kỳ thực hành không có)
        self.account_only = user_id is not None or position_id is not None or level is not None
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
    survey: SurveySummaryOut
    # Đối tượng: chức danh / cơ sở của những người trong kỳ (người thi, người được chấm), xếp theo số người nhiều trước
    positions: list[str] = []
    departments: list[str] = []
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


def _practice_people(
    db: Session, evaluations: dict[int, list[PracticeEvaluation]], filters: ResultFilters
) -> dict[int, dict[str, list[PracticeEvaluation]]]:
    """{kỳ thực hành: {người: các lượt chấm}} sau khi lọc (cùng bộ lọc với kỳ lý thuyết)."""
    allowed = filters.user_ids(db)
    result: dict[int, dict[str, list[PracticeEvaluation]]] = defaultdict(dict)
    for survey_id, items in evaluations.items():
        groups: dict[str, list[PracticeEvaluation]] = defaultdict(list)
        for evaluation in items:
            groups[person_key(evaluation)].append(evaluation)
        for key, group in groups.items():
            first = group[0]
            if first.user_id is not None:
                if allowed is not None and first.user_id not in allowed:
                    continue
            elif filters.account_only or (
                filters.department_id is not None and first.department_id != filters.department_id
            ):
                continue
            outcome = Outcome.PASSED if best_of(group).passed else Outcome.FAILED
            if filters.outcome in (None, outcome):
                result[survey_id][key] = group
    return result


def _audience(users: list[User], extra_departments: list[str] = ()) -> tuple[list[str], list[str]]:
    """(chức danh, cơ sở) có trong nhóm người, nhiều người trước."""
    positions: dict[str, int] = defaultdict(int)
    departments: dict[str, int] = defaultdict(int)
    for user in users:
        employee = user.employee
        if employee and employee.position:
            positions[employee.position.title] += 1
        if employee and employee.department:
            departments[employee.department.name] += 1
    for name in extra_departments:
        departments[name] += 1

    def top(counter: dict[str, int]) -> list[str]:
        return [name for name, _ in sorted(counter.items(), key=lambda x: (-x[1], x[0].casefold()))][:AUDIENCE_LIMIT]

    return top(positions), top(departments)


def _load_attempts(db: Session, survey_ids: list[int]) -> dict[tuple[int, int], list[ExamAttempt]]:
    result: dict[tuple[int, int], list[ExamAttempt]] = defaultdict(list)
    for attempt in (
        db.query(ExamAttempt).filter(ExamAttempt.survey_id.in_(survey_ids)).order_by(ExamAttempt.attempt_no)
    ):
        result[attempt.survey_id, attempt.user_id].append(attempt)
    return result


def _outcome(attempts: list[ExamAttempt]) -> Outcome:
    best = attempt_service.official(attempts)
    if best is not None:
        return Outcome.PASSED if best.passed else Outcome.FAILED
    return Outcome.IN_PROGRESS if attempts else Outcome.NOT_STARTED


def _people(
    db: Session, survey_ids: list[int], attempts: dict[tuple[int, int], list[ExamAttempt]], filters: ResultFilters
) -> dict[int, dict[int, Outcome]]:
    """{kỳ: {người thi: kết quả}} sau khi lọc."""
    pairs = {
        tuple(r)
        for r in db.execute(
            select(exam_survey_candidates).where(exam_survey_candidates.c.survey_id.in_(survey_ids))
        )
    }
    pairs |= set(attempts)
    allowed = filters.user_ids(db)
    result: dict[int, dict[int, Outcome]] = defaultdict(dict)
    for survey_id, user_id in pairs:
        if allowed is not None and user_id not in allowed:
            continue
        outcome = _outcome(attempts.get((survey_id, user_id), []))
        if filters.outcome in (None, outcome):
            result[survey_id][user_id] = outcome
    return result


def _vn_day_start_utc(day: date) -> datetime:
    """0h ngày `day` giờ VN, đổi ra giờ UTC không kèm múi (published_at lưu UTC)."""
    return datetime.combine(day, time.min, VN_TIMEZONE).astimezone(timezone.utc).replace(tzinfo=None)


@router.get("", response_model=list[ExamResultSummaryOut])
def list_results(
    search: str | None = Query(None, max_length=200),
    performed_from: date | None = None,
    performed_to: date | None = None,
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
):
    """performed_from / performed_to: theo NGÀY THỰC HIỆN (lần đầu công khai, giờ VN, tính trọn ngày)."""
    attempt_service.close_expired(db)
    conditions = [HAS_RESULTS, *exam_service.survey_search_conditions(search)]
    if performed_from is not None:
        conditions.append(ExamSurvey.published_at >= _vn_day_start_utc(performed_from))
    if performed_to is not None:
        conditions.append(ExamSurvey.published_at < _vn_day_start_utc(performed_to + timedelta(days=1)))
    surveys = db.query(ExamSurvey).filter(*conditions).order_by(ExamSurvey.created_at.desc(), ExamSurvey.id).all()
    theory_ids = [s.id for s in surveys if s.kind is ExamKind.THEORY]
    practice_ids = [s.id for s in surveys if s.kind is ExamKind.PRACTICE]
    people = _people(db, theory_ids, _load_attempts(db, theory_ids), filters)
    evaluated = _practice_people(db, load_evaluations(db, practice_ids), filters)
    if filters.active:
        surveys = [s for s in surveys if people[s.id] or evaluated[s.id]]
    # Hồ sơ của mọi người có mặt, để tính đối tượng
    user_ids = {u for ids in people.values() for u in ids}
    user_ids |= {g[0].user_id for groups in evaluated.values() for g in groups.values() if g[0].user_id is not None}
    users = {
        u.id: u for u in db.query(User).options(*exam_service.with_profile()).filter(User.id.in_(user_ids))
    } if user_ids else {}
    result = []
    for summary in exam_service.survey_summaries(db, surveys):
        if summary.kind is ExamKind.PRACTICE:
            groups = evaluated[summary.id]
            outcomes = [Outcome.PASSED if best_of(g).passed else Outcome.FAILED for g in groups.values()]
            members = [users[g[0].user_id] for g in groups.values() if g[0].user_id in users]
            manual = [g[0].department.name for g in groups.values() if g[0].user_id is None and g[0].department]
            positions, departments = _audience(members, manual)
        else:
            outcomes = list(people[summary.id].values())
            positions, departments = _audience([users[u] for u in people[summary.id] if u in users])
        result.append(
            ExamResultSummaryOut(
                survey=summary,
                positions=positions,
                departments=departments,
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
    survey_ids = select(ExamSurvey.id).where(HAS_RESULTS)
    users = (
        db.query(User)
        .options(*exam_service.with_profile())
        .filter(
            or_(
                User.id.in_(
                    select(exam_survey_candidates.c.user_id).where(exam_survey_candidates.c.survey_id.in_(survey_ids))
                ),
                User.id.in_(select(ExamAttempt.user_id)),
            )
        )
    )
    return exam_service.sort_people(users)


@router.get("/export")
def export_results(
    survey_ids: list[int] = Query(..., alias="survey_id", min_length=1, max_length=200),
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
):
    """Excel các kỳ đã tick, cùng bộ lọc người đang bật trên trang (số liệu khớp màn hình)."""
    wanted = set(survey_ids)
    summaries = [
        item
        for item in list_results(search=None, performed_from=None, performed_to=None, filters=filters, db=db)
        if item.survey.id in wanted
    ]
    if not summaries:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không có kết quả nào để xuất")
    details = {
        item.survey.id: (
            get_practice_results(item.survey.id, filters, db)
            if item.survey.kind is ExamKind.PRACTICE
            else get_survey_results(item.survey.id, filters, db)
        )
        for item in summaries
    }
    name = f"ket-qua-danh-gia-{today_vn():%Y%m%d}.xlsx"
    return Response(
        results_export.build(summaries, details),
        media_type=excel.XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@router.get("/practice/{survey_id}", response_model=list[PracticeRowOut])
def get_practice_results(survey_id: int, filters: ResultFilters = Depends(), db: Session = Depends(get_db)):
    """Kỳ thực hành: mỗi người được chấm 1 dòng (lượt % cao nhất) kèm mọi lượt chấm."""
    survey = (
        db.query(ExamSurvey)
        .filter(ExamSurvey.id == survey_id, ExamSurvey.kind == ExamKind.PRACTICE, HAS_RESULTS)
        .first()
    )
    if survey is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kết quả của kỳ này")
    groups = _practice_people(db, load_evaluations(db, [survey_id]), filters)[survey_id]
    criteria = {c.id: c for c in survey.criteria}
    user_ids = [g[0].user_id for g in groups.values() if g[0].user_id is not None]
    users = {
        u.id: u for u in db.query(User).options(*exam_service.with_profile()).filter(User.id.in_(user_ids))
    } if user_ids else {}
    rows = []
    for key, group in groups.items():
        first = group[0]
        user = users.get(first.user_id) if first.user_id is not None else None
        candidate = exam_service.candidate_out(user) if user else None
        rows.append(
            PracticeRowOut(
                key=key,
                user=candidate,
                person_name=(candidate.full_name or candidate.username) if candidate else (first.person_name or ""),
                department_name=candidate.department_name if candidate else (first.department.name if first.department else None),
                position_title=candidate.position_title if candidate else None,
                result=evaluation_out(best_of(group), criteria),
                evaluations=[evaluation_out(e, criteria) for e in group],
            )
        )
    rows.sort(key=lambda r: (-r.result.percent, r.person_name.casefold()))
    return rows


@router.get("/{survey_id}", response_model=list[ExamResultRowOut])
def get_survey_results(survey_id: int, filters: ResultFilters = Depends(), db: Session = Depends(get_db)):
    """Mỗi người 1 dòng: đã làm (% cao trước), đang làm, chưa làm."""
    attempt_service.close_expired(db, ExamAttempt.survey_id == survey_id)
    if db.query(ExamSurvey.id).filter(ExamSurvey.id == survey_id, HAS_RESULTS).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kết quả của kỳ khảo sát này")
    attempts = _load_attempts(db, [survey_id])
    outcomes = _people(db, [survey_id], attempts, filters)[survey_id]
    users = db.query(User).options(*exam_service.with_profile()).filter(User.id.in_(list(outcomes)))
    rows = []
    for user in users:
        mine = attempts.get((survey_id, user.id), [])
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
