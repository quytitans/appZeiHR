"""Kỳ khảo sát + đề thi: chọn câu hỏi ngẫu nhiên theo độ khó, bù khi thiếu, nhân bản, tổng hợp số liệu."""

import random
import re
from collections import Counter, defaultdict
from collections.abc import Iterable

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.personnel import Employee
from app.models.training import (
    EXAM_CODE_PREFIXES,
    SURVEY_CODE_PREFIX,
    Exam,
    ExamAttempt,
    ExamKind,
    ExamQuestion,
    ExamStatus,
    ExamSurvey,
    PracticeCriterion,
    PracticeEvaluation,
    Question,
    QuestionDifficulty,
    exam_survey_candidates,
)
from app.models.user import User
from app.modules.training.exam_schemas import (
    CandidateOut,
    CategoryBriefOut,
    ExamSummaryOut,
    SurveyBriefOut,
    SurveySummaryOut,
)
from app.modules.training.service import DIFFICULTY_LABELS, content_hash

EASY, MEDIUM, HARD = QuestionDifficulty
# Thiếu câu ở 1 độ khó -> lấy bù từ độ khó gần nhất trước
FALLBACK = {EASY: (MEDIUM, HARD), MEDIUM: (EASY, HARD), HARD: (MEDIUM, EASY)}
COPY_SUFFIX = " (bản sao)"
# Tên kỳ tối đa 200 ký tự, cột tên đề 255: chừa chỗ cho " - Đề 01" + " (bản sao)"
MAX_BASE_NAME = 200


def plan_counts(
    available: dict[QuestionDifficulty, int], wanted: dict[QuestionDifficulty, int]
) -> tuple[dict[QuestionDifficulty, int], list[str]]:
    """(số câu thực lấy ở mỗi độ khó, các câu thông báo thiếu). Mọi độ khó được lấy đủ phần của mình trước, rồi
    mới dùng câu còn dư để bù cho độ khó bị thiếu. Chỉ bù trong cùng danh mục."""
    take = {level: min(wanted[level], available.get(level, 0)) for level in QuestionDifficulty}
    left = {level: available.get(level, 0) - take[level] for level in QuestionDifficulty}
    notices = []
    for level in QuestionDifficulty:
        missing = wanted[level] - min(wanted[level], available.get(level, 0))
        if not missing:
            continue
        filled = []
        still_missing = missing
        for other in FALLBACK[level]:
            count = min(still_missing, left[other])
            if count:
                take[other] += count
                left[other] -= count
                still_missing -= count
                filled.append(f"{count} câu {DIFFICULTY_LABELS[other]}")
        notice = f"Độ khó {DIFFICULTY_LABELS[level]}: cần {wanted[level]} câu, danh mục chỉ có {available.get(level, 0)}."
        if filled:
            notice += f" Đã chọn bù {' và '.join(filled)}."
        if still_missing:
            notice += f" Vẫn thiếu {still_missing} câu vì danh mục đã hết câu hỏi."
        notices.append(notice)
    return take, notices


def pick_questions(
    pools: dict[QuestionDifficulty, list[Question]], take: dict[QuestionDifficulty, int], exam_count: int
) -> list[list[Question]]:
    """Câu hỏi của từng đề, xếp từ dễ đến khó. Ngẫu nhiên nhưng ưu tiên câu ít dùng nhất ở các đề cùng đợt,
    nên các đề khác nhau nhiều nhất có thể."""
    used: Counter[int] = Counter()
    exams = []
    for _ in range(exam_count):
        chosen = []
        for level in QuestionDifficulty:
            pool = random.sample(pools[level], len(pools[level]))
            pool.sort(key=lambda q: used[q.id])  # sort giữ thứ tự ngẫu nhiên giữa các câu dùng bằng nhau
            picked = pool[: take[level]]
            random.shuffle(picked)
            chosen += picked
        used.update(q.id for q in chosen)
        exams.append(chosen)
    return exams


def snapshot(question: Question, position: int) -> ExamQuestion:
    """Bản sao câu hỏi để đưa vào đề."""
    return ExamQuestion(
        question_id=question.id,
        position=position,
        content=question.content,
        type=question.type,
        difficulty=question.difficulty,
        options=[{"content": o.content, "is_correct": o.is_correct} for o in question.options],
    )


def search_conditions(search: str | None) -> list:
    """Tìm đề theo mã hoặc tên, mỗi từ phải khớp."""
    conditions = []
    for word in (search or "").split():
        escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        match = Exam.name.like(f"%{escaped}%")
        for kind, prefix in EXAM_CODE_PREFIXES.items():
            if code := re.fullmatch(rf"{prefix}(\d{{1,9}})", word, re.IGNORECASE):
                match = or_(match, and_(Exam.kind == kind, Exam.id == int(code[1])))
        conditions.append(match)
    return conditions


def survey_search_conditions(search: str | None) -> list:
    """Tìm kỳ theo mã (KS0001) hoặc tên, mỗi từ phải khớp."""
    conditions = []
    for word in (search or "").split():
        escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        match = ExamSurvey.name.like(f"%{escaped}%")
        if code := re.fullmatch(rf"{SURVEY_CODE_PREFIX}(\d{{1,9}})", word, re.IGNORECASE):
            match = or_(match, ExamSurvey.id == int(code[1]))
        conditions.append(match)
    return conditions


def lock_survey(db: Session, survey_id: int) -> None:
    """Như lock_exam nhưng cho kỳ: sửa cấu hình kỳ, bắt đầu thi, xem lại bài trong kỳ chạy lần lượt."""
    db.commit()
    db.query(ExamSurvey.id).filter(ExamSurvey.id == survey_id).with_for_update().first()


def survey_attempted_user_ids(db: Session, survey_id: int) -> set[int]:
    return {i for (i,) in db.query(ExamAttempt.user_id).filter(ExamAttempt.survey_id == survey_id).distinct()}


def lock_exam(db: Session, exam_id: int) -> None:
    """Sửa đề, xóa đề, bắt đầu thi và xem lại bài phải chạy lần lượt trên cùng 1 đề (vd quản lý đang lưu cấu hình đúng
    lúc có người bấm bắt đầu). GỌI TRƯỚC MỌI LẦN ĐỌC: commit để bỏ dữ liệu đã đọc trước lúc khóa, sau đó đọc gì cũng
    là bản mới nhất. Chỉ chọn id, không join: join là 1 lần đọc xảy ra trước khi chờ được khóa."""
    db.commit()
    db.query(Exam.id).filter(Exam.id == exam_id).with_for_update().first()


def attempted_user_ids(db: Session, exam_id: int) -> set[int]:
    return {i for (i,) in db.query(ExamAttempt.user_id).filter(ExamAttempt.exam_id == exam_id).distinct()}


def fill_questions(db: Session, exam: Exam) -> int:
    """Thêm ngẫu nhiên câu cùng danh mục chưa có trong đề cho tới đủ số câu yêu cầu; trả số câu đã thêm."""
    missing = exam.target_question_count - len(exam.questions)
    if missing <= 0:
        return 0
    used = {q.question_id for q in exam.questions}
    used_content = {content_hash(q.content) for q in exam.questions}  # câu gốc đã xóa rồi thêm lại
    pool = [
        q
        for q in db.query(Question).filter(Question.category_id == exam.category_id)
        if q.id not in used and q.content_hash not in used_content
    ]
    picked = random.sample(pool, min(missing, len(pool)))
    start = max((q.position for q in exam.questions), default=0) + 1
    exam.questions.extend(snapshot(q, position) for position, q in enumerate(picked, start=start))
    return len(picked)


def exam_ready_errors(question_count: int, target: int, unscored: int) -> list[str]:
    """Đề còn thiếu gì để dùng được khi kỳ công khai."""
    errors = []
    if question_count < target:
        errors.append(f"mới có {question_count}/{target} câu hỏi")
    if unscored:
        errors.append(f"còn {unscored} câu chưa đặt điểm")
    return errors


def mark_published(survey: ExamSurvey, status: ExamStatus) -> None:
    """Đặt trạng thái; lần đầu công khai thì ghi ngày công khai (= ngày thực hiện ở Kết quả đánh giá)."""
    if status is ExamStatus.PUBLISHED and survey.published_at is None:
        from app.modules.training.attempt_service import utc_now  # attempt_service nạp exam_service: tránh vòng

        survey.published_at = utc_now()
    survey.status = status


def survey_publish_errors(survey: SurveySummaryOut) -> list[str]:
    """Những gì còn thiếu để công khai kỳ. Chỉ cần ÍT NHẤT 1 đề đủ điều kiện: người thi chỉ được giao đề đủ điều kiện,
    đề đang thiếu câu / thiếu điểm thì chờ. Khớp surveyPublishErrors ở frontend (SurveyDetailPage.tsx) - sửa thì sửa cả 2."""
    errors = []
    if not survey.ready_exam_count:
        errors.append("Chưa có đề nào đủ câu hỏi và đủ điểm")
    if not survey.candidate_count:
        errors.append("Chưa chọn người thi")
    if survey.due_date is None:
        errors.append("Chưa đặt hạn làm bài")
    return errors


def generate(
    db: Session,
    *,
    survey: ExamSurvey,
    category_id: int,
    wanted: dict[QuestionDifficulty, int],
    exam_count: int,
    user_id: int,
) -> tuple[list[Exam], list[str]]:
    """Sinh thêm đề vào kỳ (chưa commit). Tên đề = tên kỳ + " - Đề NN", đánh số tiếp theo số đề đã có trong kỳ.
    Danh mục không có câu nào -> ([], [])."""
    pools: dict[QuestionDifficulty, list[Question]] = defaultdict(list)
    for question in db.query(Question).filter(Question.category_id == category_id):
        pools[question.difficulty].append(question)
    available = {level: len(pools[level]) for level in QuestionDifficulty}
    if not sum(available.values()):
        return [], []
    take, notices = plan_counts(available, wanted)
    if any(take[level] * exam_count > available[level] for level in QuestionDifficulty):
        notices.append(
            f"Danh mục có {sum(available.values())} câu, không đủ để {exam_count} đề khác nhau hoàn toàn "
            "nên một số câu xuất hiện ở nhiều đề."
        )
    start = (db.query(func.count(Exam.id)).filter(Exam.survey_id == survey.id).scalar() or 0) + 1
    # Cùng thời điểm tạo -> danh sách (mới nhất trước) giữ đúng thứ tự Đề 01, 02...
    now = db.scalar(select(func.now()))
    exams = [
        Exam(
            survey=survey,
            kind=ExamKind.THEORY,
            name=f"{survey.name[:MAX_BASE_NAME]} - Đề {number:02d}",
            category_id=category_id,
            target_question_count=sum(wanted.values()),
            created_by_id=user_id,
            created_at=now,
            questions=[snapshot(q, position) for position, q in enumerate(questions, start=1)],
        )
        for number, questions in enumerate(pick_questions(pools, take, exam_count), start=start)
    ]
    # Ghi lần lượt để id tăng đúng thứ tự đề
    for exam in exams:
        db.add(exam)
        db.flush()
    return exams, notices


def clone(db: Session, exam: Exam, user_id: int) -> Exam:
    """Bản sao y hệt câu hỏi, thứ tự, điểm, trong CÙNG kỳ. Khác mã, tên thêm "(bản sao)". Kỳ đang công khai thì bản sao
    (đủ câu, đủ điểm như bản gốc) cũng được giao cho người thi ngay."""
    copy = Exam(
        survey_id=exam.survey_id,
        kind=exam.kind,
        name=exam.name[: 255 - len(COPY_SUFFIX)] + COPY_SUFFIX,
        category_id=exam.category_id,
        target_question_count=exam.target_question_count,
        created_by_id=user_id,
        questions=[
            ExamQuestion(
                question_id=q.question_id,
                position=q.position,
                content=q.content,
                type=q.type,
                difficulty=q.difficulty,
                options=q.options,
                points=q.points,
            )
            for q in exam.questions
        ],
    )
    db.add(copy)
    db.flush()
    return copy


def survey_brief(survey: ExamSurvey) -> SurveyBriefOut:
    return SurveyBriefOut(
        id=survey.id, code=survey.code, name=survey.name, status=survey.status, archived=survey.archived_at is not None
    )


def summaries(db: Session, exams: Iterable[Exam]) -> list[ExamSummaryOut]:
    """Kèm số câu, tổng điểm - đếm bằng SQL, không nạp nội dung câu hỏi."""
    exams = list(exams)
    ids = [e.id for e in exams]
    counts: dict[int, dict[QuestionDifficulty, int]] = defaultdict(lambda: dict.fromkeys(QuestionDifficulty, 0))
    points: Counter[int] = Counter()
    unscored: Counter[int] = Counter()
    rows = (
        db.query(
            ExamQuestion.exam_id,
            ExamQuestion.difficulty,
            func.count(ExamQuestion.id),
            func.coalesce(func.sum(ExamQuestion.points), 0),
            func.sum(case((ExamQuestion.points.is_(None), 1), else_=0)),
        )
        .filter(ExamQuestion.exam_id.in_(ids))
        .group_by(ExamQuestion.exam_id, ExamQuestion.difficulty)
    )
    for exam_id, difficulty, count, total, missing in rows:
        counts[exam_id][difficulty] = count
        points[exam_id] += total
        unscored[exam_id] += int(missing)
    attempted = {i for (i,) in db.query(ExamAttempt.exam_id).filter(ExamAttempt.exam_id.in_(ids)).distinct()}
    result = []
    for e in exams:
        question_count = sum(counts[e.id].values())
        result.append(
            ExamSummaryOut(
                id=e.id,
                code=e.code,
                kind=e.kind,
                name=e.name,
                category=e.category,
                survey=survey_brief(e.survey),
                is_locked=e.id in attempted,
                archived_at=e.archived_at,
                archived_by_name=display_name(e.archived_by) if e.archived_at else None,
                created_at=e.created_at,
                difficulty_counts=counts[e.id],
                question_count=question_count,
                target_question_count=e.target_question_count,
                total_points=float(points[e.id]),
                unscored_count=unscored[e.id],
                is_ready=not exam_ready_errors(question_count, e.target_question_count, unscored[e.id]),
            )
        )
    return result


def survey_summaries(db: Session, surveys: Iterable[ExamSurvey]) -> list[SurveySummaryOut]:
    """Kèm số đề (đủ điều kiện), số người thi, đã có người làm chưa - đếm bằng SQL."""
    surveys = list(surveys)
    ids = [s.id for s in surveys]
    active = db.query(Exam).filter(Exam.survey_id.in_(ids), Exam.archived_at.is_(None)).all()
    ready: Counter[int] = Counter()
    total: Counter[int] = Counter()
    categories: dict[int, dict[int, CategoryBriefOut]] = defaultdict(dict)
    for exam in summaries(db, active):
        total[exam.survey.id] += 1
        ready[exam.survey.id] += exam.is_ready
        categories[exam.survey.id].setdefault(
            exam.category.id, CategoryBriefOut(id=exam.category.id, name=exam.category.name)
        )
    people = dict(
        db.query(exam_survey_candidates.c.survey_id, func.count())
        .filter(exam_survey_candidates.c.survey_id.in_(ids))
        .group_by(exam_survey_candidates.c.survey_id)
        .all()
    )
    attempted = {i for (i,) in db.query(ExamAttempt.survey_id).filter(ExamAttempt.survey_id.in_(ids)).distinct()}
    criteria = dict(
        db.query(PracticeCriterion.survey_id, func.count())
        .filter(PracticeCriterion.survey_id.in_(ids))
        .group_by(PracticeCriterion.survey_id)
        .all()
    )
    evaluations = dict(
        db.query(PracticeEvaluation.survey_id, func.count())
        .filter(PracticeEvaluation.survey_id.in_(ids))
        .group_by(PracticeEvaluation.survey_id)
        .all()
    )
    for s in surveys:
        if s.kind is ExamKind.PRACTICE and s.category is not None:
            categories[s.id][s.category.id] = CategoryBriefOut(id=s.category.id, name=s.category.name)
    return [
        SurveySummaryOut(
            id=s.id,
            code=s.code,
            kind=s.kind,
            name=s.name,
            status=s.status,
            published_at=s.published_at,
            pass_percent=s.pass_percent,
            duration_minutes=s.duration_minutes,
            due_date=s.due_date,
            is_overdue=s.is_overdue,
            allow_retake=s.allow_retake,
            # Thực hành: đã có lượt chấm thì khóa tiêu chí, % đạt
            is_locked=s.id in attempted or bool(evaluations.get(s.id)),
            created_at=s.created_at,
            archived_at=s.archived_at,
            archived_by_name=display_name(s.archived_by) if s.archived_at else None,
            exam_count=total[s.id],
            ready_exam_count=ready[s.id],
            candidate_count=people.get(s.id, 0),
            categories=sorted(categories[s.id].values(), key=lambda c: c.name.lower()),
            criteria_count=criteria.get(s.id, 0),
            evaluation_count=evaluations.get(s.id, 0),
        )
        for s in surveys
    ]


def display_name(user: User | None) -> str | None:
    if user is None:
        return None
    return (user.employee.full_name if user.employee else None) or user.username


def candidate_out(user: User) -> CandidateOut:
    employee = user.employee
    position = employee.position if employee else None
    department = employee.department if employee else None
    return CandidateOut(
        id=user.id,
        username=user.username,
        full_name=(employee.full_name or None) if employee else None,
        department_id=department.id if department else None,
        department_name=department.name if department else None,
        position_id=position.id if position else None,
        position_title=position.title if position else None,
        level=position.level if position else None,
        work_status=employee.work_status if employee else None,
        start_date=employee.start_date if employee else None,
        is_active=user.is_active,
    )


def sort_people(users: Iterable[User]) -> list[CandidateOut]:
    return sorted((candidate_out(u) for u in users), key=lambda c: (c.full_name or c.username).casefold())


def with_profile():
    """Nạp sẵn hồ sơ của tài khoản, tránh mỗi người 1 truy vấn."""
    profile = selectinload(User.employee)
    return profile.selectinload(Employee.position), profile.selectinload(Employee.department)
