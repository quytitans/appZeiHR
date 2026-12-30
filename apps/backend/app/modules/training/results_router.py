"""Kết quả đánh giá theo KỲ KHẢO SÁT: người quản lý xem ai đã làm, đạt hay không (mỗi người 1 kết quả = lượt có % cao
nhất trong kỳ, mỗi lượt có thể là 1 đề khác). Kỳ thực hành: mỗi người được chấm 1 dòng, lượt chấm tốt nhất.
Bài có câu tự luận: người quản lý chấm Đạt / Không đạt ngay tại đây. Kết quả của chính mình nằm ở attempt_router.py."""

import enum
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.common import excel
from app.common.access import require_module_manage
from app.common.dates import VN_TIMEZONE, today_vn
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.personnel import Employee, Position, PositionLevel
from app.models.training import (
    AttemptEnd,
    ExamAttempt,
    ExamKind,
    ExamStatus,
    ExamSurvey,
    PracticeCriterion,
    PracticeEvaluation,
    QuestionType,
    exam_survey_candidates,
)
from app.models.user import User
from app.modules.training import attempt_service, exam_service, results_export
from app.modules.training.attempt_schemas import AttemptOut, AttemptResultOut
from app.modules.training.exam_schemas import CandidateOut, SurveySummaryOut
from app.modules.training.practice_router import best_of, evaluation_out, load_evaluations, person_key
from app.modules.training.practice_schemas import PracticeRowOut
from app.modules.system_logs.schemas import UtcDateTime

router = APIRouter(
    prefix="/training/results",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training")), Depends(exam_service.require_visible_survey)],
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
    PENDING = "pending"  # đã nộp, chờ chấm tự luận (chưa có lượt nào đạt)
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
    pending: int
    # Số người còn bài tự luận chờ chấm (kể cả người đã đạt ở lượt khác)
    to_grade: int = 0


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
    # Có bài chứa câu tự luận (mở ra xem / chấm được) và số câu còn chờ chấm ở mọi lượt
    has_essay: bool
    ungraded_count: int


class GradingQueueOut(BaseModel):
    """1 kỳ còn bài tự luận chờ chấm."""

    survey_id: int
    code: str
    name: str
    people: int


class EssayOut(BaseModel):
    question_id: int
    content: str
    sample_answer: str | None
    points: float | None
    # NULL = bỏ trống (tự tính không đạt, không phải chấm)
    answer: str | None
    # NULL = chờ chấm
    passed: bool | None


class EssayAttemptOut(AttemptOut):
    attempt_id: int
    essays: list[EssayOut]
    graded_at: UtcDateTime | None
    graded_by_name: str | None


class EssayGradeIn(BaseModel):
    passed: bool


class SurveyRefOut(BaseModel):
    id: int
    code: str
    name: str
    kind: ExamKind
    published_at: UtcDateTime | None
    archived: bool


class PersonSurveyOut(BaseModel):
    """1 kỳ của 1 người: có đúng 1 trong 2 (lý thuyết / thực hành)."""

    survey: SurveyRefOut
    outcome: Outcome
    theory: ExamResultRowOut | None = None
    practice: PracticeRowOut | None = None


class PersonResultOut(BaseModel):
    key: str
    # NULL = người nhập tay ở kỳ thực hành
    user: CandidateOut | None
    person_name: str
    position_title: str | None
    department_name: str | None
    # Kỳ thực hiện gần nhất trước
    surveys: list[PersonSurveyOut]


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
        if best.passed is None:
            return Outcome.PENDING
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


def _xlsx(content: bytes, name: str) -> Response:
    filename = quote(f"{name}-{today_vn():%Y%m%d}.xlsx")
    return Response(
        content,
        media_type=excel.XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )


def survey_ref(survey: ExamSurvey) -> SurveyRefOut:
    return SurveyRefOut(
        id=survey.id,
        code=survey.code,
        name=survey.name,
        kind=survey.kind,
        published_at=survey.published_at,
        archived=survey.archived_at is not None,
    )


def load_users(db: Session, user_ids: set[int]) -> dict[int, User]:
    if not user_ids:
        return {}
    return {u.id: u for u in db.query(User).options(*exam_service.with_profile()).filter(User.id.in_(user_ids))}


def _theory_row(user: User, attempts: list[ExamAttempt], outcome: Outcome) -> ExamResultRowOut:
    best = attempt_service.official(attempts)
    done = [a for a in attempts if a.submitted_at]
    return ExamResultRowOut(
        user=exam_service.candidate_out(user),
        outcome=outcome,
        result=attempt_service.result_out(best) if best else None,
        attempts=[
            AttemptRowOut(**out.model_dump(), leave_count=attempt.leave_count)
            for out, attempt in zip(attempt_service.finished_out(attempts), done, strict=True)
        ],
        retaking=best is not None and attempts[-1].submitted_at is None,
        has_essay=any(a.essay_grades for a in done),
        ungraded_count=sum(a.ungraded_count for a in done),
    )


def practice_row(
    key: str, group: list[PracticeEvaluation], criteria: dict[int, PracticeCriterion], users: dict[int, User]
) -> PracticeRowOut:
    first = group[0]
    user = users.get(first.user_id) if first.user_id is not None else None
    candidate = exam_service.candidate_out(user) if user else None
    manual_department = first.department.name if first.department else None
    return PracticeRowOut(
        key=key,
        user=candidate,
        person_name=(candidate.full_name or candidate.username) if candidate else (first.person_name or ""),
        department_name=candidate.department_name if candidate else manual_department,
        position_title=candidate.position_title if candidate else None,
        result=evaluation_out(best_of(group), criteria),
        evaluations=[evaluation_out(e, criteria) for e in group],
    )


def _vn_day_start_utc(day: date) -> datetime:
    """0h ngày `day` giờ VN, đổi ra giờ UTC không kèm múi (published_at lưu UTC)."""
    return datetime.combine(day, time.min, VN_TIMEZONE).astimezone(timezone.utc).replace(tzinfo=None)


class SurveyFilters:
    """Bộ lọc theo KỲ, dùng chung cho 2 cách xem (theo kỳ / theo nhân sự).
    performed_from / performed_to: theo NGÀY THỰC HIỆN (lần đầu công khai, giờ VN, tính trọn ngày).
    archived: false = kỳ đang dùng, true = kỳ đã xóa (trong Lưu trữ), không gửi = cả hai.
    survey_id: chỉ 1 kỳ (nút Làm mới trên từng thẻ)."""

    def __init__(
        self,
        performed_from: date | None = None,
        performed_to: date | None = None,
        archived: bool | None = None,
        survey_id: int | None = None,
    ):
        self.conditions = []
        if survey_id is not None:
            self.conditions.append(ExamSurvey.id == survey_id)
        if performed_from is not None:
            self.conditions.append(ExamSurvey.published_at >= _vn_day_start_utc(performed_from))
        if performed_to is not None:
            self.conditions.append(ExamSurvey.published_at < _vn_day_start_utc(performed_to + timedelta(days=1)))
        if archived is not None:
            self.conditions.append(
                ExamSurvey.archived_at.is_not(None) if archived else ExamSurvey.archived_at.is_(None)
            )


@router.get("", response_model=list[ExamResultSummaryOut])
def list_results(
    search: str | None = Query(None, max_length=200),
    survey_filters: SurveyFilters = Depends(),
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mỗi kỳ 1 dòng; kỳ còn bài tự luận chờ chấm lên đầu."""
    attempt_service.close_expired(db)
    conditions = [
        HAS_RESULTS,
        *exam_service.survey_scope(current_user),
        *exam_service.survey_search_conditions(search),
        *survey_filters.conditions,
    ]
    surveys = db.query(ExamSurvey).filter(*conditions).order_by(ExamSurvey.created_at.desc(), ExamSurvey.id).all()
    theory_ids = [s.id for s in surveys if s.kind is ExamKind.THEORY]
    practice_ids = [s.id for s in surveys if s.kind is ExamKind.PRACTICE]
    attempts = _load_attempts(db, theory_ids)
    people = _people(db, theory_ids, attempts, filters)
    evaluated = _practice_people(db, load_evaluations(db, practice_ids), filters)
    if filters.active:
        surveys = [s for s in surveys if people[s.id] or evaluated[s.id]]
    # Hồ sơ của mọi người có mặt, để tính đối tượng
    user_ids = {u for ids in people.values() for u in ids}
    user_ids |= {g[0].user_id for groups in evaluated.values() for g in groups.values() if g[0].user_id is not None}
    users = load_users(db, user_ids)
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
                pending=outcomes.count(Outcome.PENDING),
                to_grade=sum(
                    any(attempt_service.is_waiting(a) for a in attempts.get((summary.id, user_id), []))
                    for user_id in people[summary.id]
                ),
            )
        )
    result.sort(key=lambda item: item.to_grade == 0)  # sort ổn định: trong mỗi nhóm giữ nguyên mới nhất trước
    return result


@router.get("/grading-queue", response_model=list[GradingQueueOut])
def grading_queue(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Mọi kỳ còn bài tự luận chờ chấm, KHÔNG theo bộ lọc của trang (kỳ tháng trước chưa chấm vẫn phải nhắc).
    Kỳ trong Lưu trữ không nhắc nữa nhưng vẫn mở ra chấm được."""
    attempt_service.close_expired(db)
    rows = (
        db.query(ExamSurvey, func.count(func.distinct(ExamAttempt.user_id)))
        .join(ExamAttempt, ExamAttempt.survey_id == ExamSurvey.id)
        .filter(
            ExamSurvey.archived_at.is_(None),
            ExamAttempt.submitted_at.is_not(None),
            ExamAttempt.passed.is_(None),
            *exam_service.survey_scope(current_user),
        )
        .group_by(ExamSurvey.id)
        .order_by(ExamSurvey.created_at.desc())
    )
    return [GradingQueueOut(survey_id=s.id, code=s.code, name=s.name, people=n) for s, n in rows]


@router.get("/by-person", response_model=list[PersonResultOut])
def list_by_person(
    survey_filters: SurveyFilters = Depends(),
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Xem theo nhân sự: mỗi người kèm mọi kỳ đã tham gia (được giao / đã làm / được chấm thực hành) và kết quả từng kỳ.
    Cùng bộ lọc với list_results nên số liệu 2 cách xem luôn khớp nhau."""
    attempt_service.close_expired(db)
    surveys = (
        db.query(ExamSurvey)
        .filter(HAS_RESULTS, *exam_service.survey_scope(current_user), *survey_filters.conditions)
        .order_by(ExamSurvey.published_at.is_(None), ExamSurvey.published_at.desc(), ExamSurvey.id.desc())
        .all()
    )
    theory_ids = [s.id for s in surveys if s.kind is ExamKind.THEORY]
    practice_ids = [s.id for s in surveys if s.kind is ExamKind.PRACTICE]
    attempts = _load_attempts(db, theory_ids)
    people = _people(db, theory_ids, attempts, filters)
    evaluated = _practice_people(db, load_evaluations(db, practice_ids), filters)
    users = load_users(
        db,
        {u for ids in people.values() for u in ids}
        | {g[0].user_id for groups in evaluated.values() for g in groups.values() if g[0].user_id is not None},
    )
    criteria = {
        c.id: c for c in db.query(PracticeCriterion).filter(PracticeCriterion.survey_id.in_(practice_ids))
    } if practice_ids else {}
    result: dict[str, PersonResultOut] = {}

    def add(key: str, item: PersonSurveyOut, candidate: CandidateOut | None, manual: PracticeRowOut | None) -> None:
        person = result.get(key)
        if person is None:
            person = result[key] = PersonResultOut(
                key=key,
                user=candidate,
                person_name=(candidate.full_name or candidate.username) if candidate else manual.person_name,
                position_title=candidate.position_title if candidate else None,
                department_name=candidate.department_name if candidate else manual.department_name,
                surveys=[],
            )
        person.surveys.append(item)

    for survey in surveys:
        ref = survey_ref(survey)
        for user_id, outcome in people[survey.id].items():
            if user := users.get(user_id):
                row = _theory_row(user, attempts.get((survey.id, user_id), []), outcome)
                add(f"u{user_id}", PersonSurveyOut(survey=ref, outcome=outcome, theory=row), row.user, None)
        for key, group in evaluated[survey.id].items():
            row = practice_row(key, group, criteria, users)
            outcome = Outcome.PASSED if row.result.passed else Outcome.FAILED
            person = f"u{row.user.id}" if row.user else f"m{key}"
            add(person, PersonSurveyOut(survey=ref, outcome=outcome, practice=row), row.user, row)
    return sorted(result.values(), key=lambda p: p.person_name.casefold())


@router.get("/by-person/export")
def export_people(
    keys: list[str] = Query(..., alias="key", min_length=1, max_length=100),
    survey_filters: SurveyFilters = Depends(),
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Excel các nhân sự đã tick (key của list_by_person), cùng bộ lọc đang bật trên trang."""
    wanted = set(keys)
    people = [p for p in list_by_person(survey_filters, filters, db, current_user) if p.key in wanted]
    if not people:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không có kết quả nào để xuất")
    return _xlsx(results_export.build_people(people), "ket-qua-nhan-su")


@router.get("/people", response_model=list[CandidateOut])
def list_people(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Mọi người có mặt trong trang kết quả, để dựng bộ lọc (tên, cơ sở / phòng ban, chức danh, Zei Level)."""
    survey_ids = select(ExamSurvey.id).where(HAS_RESULTS, *exam_service.survey_scope(current_user))
    users = (
        db.query(User)
        .options(*exam_service.with_profile())
        .filter(
            or_(
                User.id.in_(
                    select(exam_survey_candidates.c.user_id).where(exam_survey_candidates.c.survey_id.in_(survey_ids))
                ),
                User.id.in_(select(ExamAttempt.user_id).where(ExamAttempt.survey_id.in_(survey_ids))),
                User.id.in_(
                    select(PracticeEvaluation.user_id).where(
                        PracticeEvaluation.survey_id.in_(survey_ids), PracticeEvaluation.user_id.is_not(None)
                    )
                ),
            )
        )
    )
    return exam_service.sort_people(users)


@router.get("/export")
def export_results(
    survey_ids: list[int] = Query(..., alias="survey_id", min_length=1, max_length=200),
    filters: ResultFilters = Depends(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Excel các kỳ đã tick, cùng bộ lọc người đang bật trên trang (số liệu khớp màn hình)."""
    wanted = set(survey_ids)
    summaries = [
        item
        for item in list_results(search=None, survey_filters=SurveyFilters(), filters=filters, db=db, current_user=current_user)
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
    return _xlsx(results_export.build(summaries, details), "ket-qua-danh-gia")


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
    users = load_users(db, {g[0].user_id for g in groups.values() if g[0].user_id is not None})
    rows = [practice_row(key, group, criteria, users) for key, group in groups.items()]
    rows.sort(key=lambda r: (-r.result.percent, r.person_name.casefold()))
    return rows


@router.get("/{survey_id}", response_model=list[ExamResultRowOut])
def get_survey_results(survey_id: int, filters: ResultFilters = Depends(), db: Session = Depends(get_db)):
    """Mỗi người 1 dòng: còn bài chờ chấm, đã có kết quả (% cao trước), đang làm, chưa làm."""
    attempt_service.close_expired(db, ExamAttempt.survey_id == survey_id)
    if db.query(ExamSurvey.id).filter(ExamSurvey.id == survey_id, HAS_RESULTS).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy kết quả của kỳ khảo sát này")
    attempts = _load_attempts(db, [survey_id])
    outcomes = _people(db, [survey_id], attempts, filters)[survey_id]
    rows = [
        _theory_row(user, attempts.get((survey_id, user.id), []), outcomes[user.id])
        for user in load_users(db, set(outcomes)).values()
    ]
    order = {Outcome.PENDING: 0, Outcome.PASSED: 0, Outcome.FAILED: 0, Outcome.IN_PROGRESS: 1, Outcome.NOT_STARTED: 2}
    rows.sort(
        key=lambda r: (
            not r.ungraded_count,
            order[r.outcome],
            -r.result.percent if r.result else 0,
            (r.user.full_name or r.user.username).casefold(),
        )
    )
    return rows


# ---------- Chấm tự luận ----------


def _essay_attempt_out(db: Session, attempt: ExamAttempt) -> EssayAttemptOut:
    grades = attempt.essay_grades or {}
    # Dừng thi = giấy trắng: không hiện phần đã gõ dở, không phải chấm
    answers = {} if attempt.end_reason is AttemptEnd.STOPPED else attempt.essay_answers or {}
    return EssayAttemptOut(
        attempt_id=attempt.id,
        attempt_no=attempt.attempt_no,
        exam_code=attempt.exam.code,
        result=attempt_service.result_out(attempt),
        essays=[
            EssayOut(
                question_id=q.id,
                content=q.content,
                sample_answer=q.sample_answer,
                points=q.points,
                answer=answers.get(str(q.id)),
                passed=grades.get(str(q.id)),
            )
            for q in attempt_service.questions_of(db, attempt)
            if q.type is QuestionType.ESSAY
        ],
        graded_at=attempt.graded_at,
        graded_by_name=exam_service.display_name(attempt.graded_by),
    )


@router.get("/{survey_id}/essays/{user_id}", response_model=list[EssayAttemptOut])
def list_essays(survey_id: int, user_id: int, db: Session = Depends(get_db)):
    """Câu tự luận + câu trả lời của 1 người trong kỳ, theo từng lượt đã nộp: lượt còn chờ chấm trước, rồi mới nhất trước."""
    attempts = [
        a for a in attempt_service.attempts_of(db, survey_id, user_id) if a.submitted_at is not None and a.essay_grades
    ]
    attempts.sort(key=lambda a: (not attempt_service.is_waiting(a), -a.attempt_no))
    return [_essay_attempt_out(db, a) for a in attempts]


@router.put("/{survey_id}/attempts/{attempt_id}/essays/{question_id}", response_model=EssayAttemptOut)
def grade_essay(
    survey_id: int,
    attempt_id: int,
    question_id: int,
    payload: EssayGradeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Chấm 1 câu Đạt / Không đạt (chấm lại được). Đạt = đủ điểm của câu; chấm hết các câu thì bài có kết quả."""
    grader_id = current_user.id
    db.commit()  # bỏ dữ liệu đã đọc trước lúc khóa: 2 người cùng chấm 1 bài phải lần lượt, không ghi đè nhau
    attempt = attempt_service.lock(db, attempt_id)
    if attempt is None or attempt.survey_id != survey_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy bài làm")
    attempt_service.grade_essay(
        attempt, attempt_service.questions_of(db, attempt), question_id, payload.passed, grader_id
    )
    db.commit()
    return _essay_attempt_out(db, attempt)
