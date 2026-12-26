"""Ngân hàng đề thi: chọn câu hỏi ngẫu nhiên theo độ khó, bù khi thiếu, nhân bản."""

import random
import re
from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import date

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.personnel import Employee
from app.models.training import (
    EXAM_CODE_PREFIXES,
    Exam,
    ExamAttempt,
    ExamKind,
    ExamQuestion,
    Question,
    QuestionDifficulty,
    exam_candidates,
)
from app.models.user import User
from app.modules.training.exam_schemas import CandidateOut, ExamSummaryOut
from app.modules.training.service import DIFFICULTY_LABELS, content_hash

EASY, MEDIUM, HARD = QuestionDifficulty
# Thiếu câu ở 1 độ khó -> lấy bù từ độ khó gần nhất trước
FALLBACK = {EASY: (MEDIUM, HARD), MEDIUM: (EASY, HARD), HARD: (MEDIUM, EASY)}
COPY_SUFFIX = " (bản sao)"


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


def publish_errors(exam: Exam, candidate_count: int) -> list[str]:
    """Những gì còn thiếu để công khai đề. Khớp publishErrors ở frontend (ExamDetailPage.tsx) - sửa thì sửa cả 2."""
    errors = []
    if len(exam.questions) < exam.target_question_count:
        errors.append(f"Mới có {len(exam.questions)}/{exam.target_question_count} câu hỏi")
    if unscored := sum(q.points is None for q in exam.questions):
        errors.append(f"Còn {unscored} câu chưa đặt điểm")
    if not candidate_count:
        errors.append("Chưa chọn người thi")
    if exam.due_date is None:
        errors.append("Chưa đặt hạn làm bài")
    return errors


def generate(
    db: Session,
    *,
    name: str,
    category_id: int,
    wanted: dict[QuestionDifficulty, int],
    exam_count: int,
    pass_percent: int,
    duration_minutes: int,
    due_date: date,
    allow_retake: bool,
    user_id: int,
) -> tuple[list[Exam], list[str]]:
    """Tạo đề (chưa commit). Danh mục không có câu nào -> ([], [])."""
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
    # Cùng thời điểm tạo -> danh sách (mới nhất trước) giữ đúng thứ tự Đề 01, 02...
    now = db.scalar(select(func.now()))
    exams = [
        Exam(
            kind=ExamKind.THEORY,
            name=name if exam_count == 1 else f"{name} - Đề {number:02d}",
            category_id=category_id,
            target_question_count=sum(wanted.values()),
            pass_percent=pass_percent,
            duration_minutes=duration_minutes,
            due_date=due_date,
            allow_retake=allow_retake,
            created_by_id=user_id,
            created_at=now,
            questions=[
                snapshot(q, position)
                for position, q in enumerate(questions, start=1)
            ],
        )
        for number, questions in enumerate(pick_questions(pools, take, exam_count), start=1)
    ]
    # Ghi lần lượt để id tăng đúng thứ tự đề
    for exam in exams:
        db.add(exam)
        db.flush()
    return exams, notices


def clone(db: Session, exam: Exam, user_id: int) -> Exam:
    """Bản sao y hệt: câu hỏi, thứ tự, điểm, điểm đạt, thời gian, người thi. Khác mã, tên thêm "(bản sao)" và luôn là Bản nháp
    để đề không tự hiện với người thi."""
    copy = Exam(
        kind=exam.kind,
        name=exam.name[: 255 - len(COPY_SUFFIX)] + COPY_SUFFIX,
        category_id=exam.category_id,
        target_question_count=exam.target_question_count,
        pass_percent=exam.pass_percent,
        duration_minutes=exam.duration_minutes,
        due_date=exam.due_date,
        allow_retake=exam.allow_retake,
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
        candidates=list(exam.candidates),
    )
    db.add(copy)
    db.flush()
    return copy


def summaries(db: Session, exams: Iterable[Exam]) -> list[ExamSummaryOut]:
    """Kèm số câu, tổng điểm, số người thi - đếm bằng SQL, không nạp nội dung câu hỏi."""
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
    people = dict(
        db.query(exam_candidates.c.exam_id, func.count())
        .filter(exam_candidates.c.exam_id.in_(ids))
        .group_by(exam_candidates.c.exam_id)
        .all()
    )
    attempted = {i for (i,) in db.query(ExamAttempt.exam_id).filter(ExamAttempt.exam_id.in_(ids)).distinct()}
    return [
        ExamSummaryOut(
            id=e.id,
            code=e.code,
            kind=e.kind,
            name=e.name,
            category=e.category,
            status=e.status,
            pass_percent=e.pass_percent,
            duration_minutes=e.duration_minutes,
            due_date=e.due_date,
            is_overdue=e.is_overdue,
            allow_retake=e.allow_retake,
            is_locked=e.id in attempted,
            archived_at=e.archived_at,
            archived_by_name=display_name(e.archived_by) if e.archived_at else None,
            created_at=e.created_at,
            difficulty_counts=counts[e.id],
            question_count=sum(counts[e.id].values()),
            target_question_count=e.target_question_count,
            total_points=float(points[e.id]),
            unscored_count=unscored[e.id],
            candidate_count=people.get(e.id, 0),
        )
        for e in exams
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
