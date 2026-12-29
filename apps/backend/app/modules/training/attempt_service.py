"""Làm bài thi theo kỳ khảo sát: chọn đề cho người thi, bắt đầu, lưu câu trả lời, chấm điểm. Giờ thi do máy chủ giữ."""

import random
from datetime import datetime, timedelta, timezone
from decimal import ROUND_DOWN, Decimal

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.training import AttemptEnd, Exam, ExamAttempt, ExamQuestion, ExamSurvey, QuestionType
from app.modules.training.attempt_schemas import AttemptOut, AttemptResultOut, ReviewOptionOut, ReviewQuestionOut

# Hết giờ thì máy người thi tự nộp; chừa thời gian cho lần gửi cuối đi qua mạng chậm. Quá mức này chỉ chấm câu đã lưu.
SUBMIT_GRACE = timedelta(seconds=15)


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def _shuffled(items: list[int], previous: list[int] | None) -> list[int]:
    """Thứ tự ngẫu nhiên, khác lần trước (nếu có từ 2 phần tử)."""
    result = random.sample(items, len(items))
    while len(items) > 1 and result == previous:
        result = random.sample(items, len(items))
    return result


def pick_exam(ready_exam_ids: list[int], attempts: list[ExamAttempt]) -> int | None:
    """Đề cho lượt mới của 1 người trong kỳ: ngẫu nhiên trong các đề đủ điều kiện mà người này CHƯA làm. Làm hết rồi
    thì quay vòng: chọn trong các đề làm ít lần nhất, tránh đề vừa làm ở lượt trước (nếu kỳ có từ 2 đề)."""
    if not ready_exam_ids:
        return None
    used = {exam_id: 0 for exam_id in ready_exam_ids}
    for attempt in attempts:
        if attempt.exam_id in used:
            used[attempt.exam_id] += 1
    fresh = [i for i, n in used.items() if n == 0]
    if fresh:
        return random.choice(fresh)
    previous = attempts[-1].exam_id if attempts else None
    pool = [i for i in ready_exam_ids if i != previous] or ready_exam_ids
    fewest = min(used[i] for i in pool)
    return random.choice([i for i in pool if used[i] == fewest])


def new_attempt(
    survey: ExamSurvey,
    exam: Exam,
    user_id: int,
    questions: list[ExamQuestion],
    previous: ExamAttempt | None = None,
) -> ExamAttempt:
    """Mỗi lượt xáo cả thứ tự câu lẫn thứ tự phương án của từng câu. Số phút lấy từ kỳ."""
    now = utc_now()
    same_exam = previous is not None and previous.exam_id == exam.id
    old_options = (previous.option_order if same_exam else None) or {}
    return ExamAttempt(
        survey_id=survey.id,
        exam_id=exam.id,
        user_id=user_id,
        attempt_no=previous.attempt_no + 1 if previous else 1,
        started_at=now,
        deadline_at=now + timedelta(minutes=survey.duration_minutes),
        question_order=_question_order(questions, previous.question_order if same_exam else None),
        option_order={
            str(q.id): _shuffled(list(range(len(q.options))), old_options.get(str(q.id))) for q in questions
        },
        answers={},
        leave_count=0,
    )


def _question_order(questions: list[ExamQuestion], previous: list[int] | None) -> list[int]:
    """Xáo riêng từng phần: trắc nghiệm trước, tự luận sau (người thi làm xong phần chọn nhanh rồi mới viết)."""
    result = []
    for is_essay in (False, True):
        part = [q.id for q in questions if (q.type is QuestionType.ESSAY) is is_essay]
        result += _shuffled(part, [i for i in previous if i in part] if previous else None)
    return result


def option_order_of(attempt: ExamAttempt, question: ExamQuestion) -> list[int]:
    """[vị trí gốc của phương án hiện ở dòng 1, dòng 2...]"""
    return (attempt.option_order or {}).get(str(question.id)) or list(range(len(question.options)))


def shown_options(attempt: ExamAttempt, question: ExamQuestion) -> list[str]:
    return [question.options[i]["content"] for i in option_order_of(attempt, question)]


def shown_answers(attempt: ExamAttempt, questions: list[ExamQuestion]) -> dict[int, list[int]]:
    """Câu trả lời đã lưu, đổi từ vị trí gốc sang vị trí người thi đang thấy."""
    result = {}
    for question in questions:
        if chosen := attempt.answers.get(str(question.id)):
            order = option_order_of(attempt, question)
            result[question.id] = sorted(order.index(i) for i in chosen)
    return result


def add_leaves(attempt: ExamAttempt, leaves: int) -> None:
    attempt.leave_count = min(attempt.leave_count + leaves, 9999)


def questions_of(db: Session, attempt: ExamAttempt) -> list[ExamQuestion]:
    """Câu hỏi theo thứ tự riêng của người thi."""
    by_id = {q.id: q for q in db.query(ExamQuestion).filter(ExamQuestion.id.in_(attempt.question_order))}
    return [by_id[i] for i in attempt.question_order if i in by_id]


def merge_answers(attempt: ExamAttempt, questions: list[ExamQuestion], incoming: dict[int, list[int]]) -> None:
    """incoming dùng vị trí phương án người thi đang thấy; lưu xuống DB là vị trí gốc."""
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
            order = option_order_of(attempt, question)
            answers[str(question_id)] = sorted(order[i] for i in picked)
        else:
            answers.pop(str(question_id), None)
    attempt.answers = answers


def merge_essays(attempt: ExamAttempt, questions: list[ExamQuestion], incoming: dict[int, str]) -> None:
    essay_ids = {q.id for q in questions if q.type is QuestionType.ESSAY}
    if incoming.keys() - essay_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Câu trả lời không hợp lệ. Vui lòng tải lại trang."
        )
    essays = dict(attempt.essay_answers or {})
    for question_id, text in incoming.items():
        if text.strip():
            essays[str(question_id)] = text
        else:
            essays.pop(str(question_id), None)
    attempt.essay_answers = essays or None


def answered_count(attempt: ExamAttempt) -> int:
    return len(attempt.answers) + len(attempt.essay_answers or {})


def is_correct(question: ExamQuestion, chosen: list[int] | None) -> bool:
    """Câu nhiều đáp án phải chọn đủ và đúng hết mới tính, không có điểm từng phần."""
    return bool(chosen) and set(chosen) == {i for i, o in enumerate(question.options) if o["is_correct"]}


def finish(attempt: ExamAttempt, questions: list[ExamQuestion], reason: AttemptEnd) -> None:
    """Nộp bài: chấm trắc nghiệm; câu tự luận có trả lời thì chờ chấm tay, bỏ trống thì không đạt.
    Dừng thi = giấy trắng: 0 điểm, không phải chấm gì, câu đã trả lời vẫn giữ lại để tra."""
    stopped = reason is AttemptEnd.STOPPED
    essays = attempt.essay_answers or {}
    attempt.essay_grades = {
        str(q.id): None if not stopped and str(q.id) in essays else False
        for q in questions
        if q.type is QuestionType.ESSAY
    } or None
    attempt.end_reason = reason
    attempt.submitted_at = attempt.deadline_at if reason is AttemptEnd.TIMED_OUT else utc_now()
    attempt.total_points = sum((q.points or Decimal(0) for q in questions), Decimal(0))
    attempt.pass_percent = attempt.survey.pass_percent
    settle(attempt, questions)


def settle(attempt: ExamAttempt, questions: list[ExamQuestion]) -> None:
    """Tính điểm từ trắc nghiệm + các câu tự luận đã chấm. Còn câu chờ chấm thì passed = NULL (chưa có kết quả)."""
    grades = attempt.essay_grades or {}
    correct = (
        []
        if attempt.end_reason is AttemptEnd.STOPPED
        else [
            q
            for q in questions
            if (grades.get(str(q.id)) if q.type is QuestionType.ESSAY else is_correct(q, attempt.answers.get(str(q.id))))
        ]
    )
    attempt.correct_count = len(correct)
    attempt.score = sum((q.points or Decimal(0) for q in correct), Decimal(0))
    attempt.passed = (
        None
        if attempt.ungraded_count
        else attempt.total_points > 0 and attempt.score * 100 >= attempt.pass_percent * attempt.total_points
    )


def grade_essay(attempt: ExamAttempt, questions: list[ExamQuestion], question_id: int, passed: bool, user_id: int) -> None:
    """Người quản lý chấm (hoặc chấm lại) 1 câu tự luận của bài đã nộp. Chấm xong câu cuối thì bài có kết quả."""
    key = str(question_id)
    if attempt.submitted_at is None or key not in (attempt.essay_grades or {}):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy câu tự luận cần chấm")
    if attempt.end_reason is AttemptEnd.STOPPED or key not in (attempt.essay_answers or {}):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Câu này bị bỏ trống nên tự tính là không đạt"
        )
    attempt.essay_grades = {**attempt.essay_grades, key: passed}
    attempt.graded_at = utc_now()
    attempt.graded_by_id = user_id
    settle(attempt, questions)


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


def attempts_of(db: Session, survey_id: int, user_id: int) -> list[ExamAttempt]:
    """Các lượt của 1 người trong 1 kỳ, cũ trước."""
    return (
        db.query(ExamAttempt)
        .filter(ExamAttempt.survey_id == survey_id, ExamAttempt.user_id == user_id)
        .order_by(ExamAttempt.attempt_no)
        .all()
    )


def _ratio(attempt: ExamAttempt) -> Decimal:
    return attempt.score / attempt.total_points if attempt.total_points else Decimal(0)


def official(attempts: list[ExamAttempt]) -> ExamAttempt | None:
    """Lượt được tính là kết quả: % điểm cao nhất (các lượt có thể là các đề khác tổng điểm nên so theo %), bằng nhau
    thì lượt làm trước. Lượt CHỜ CHẤM chỉ được chọn khi chưa có lượt nào đạt (kết quả còn có thể đổi thành đạt).
    None = chưa làm xong lượt nào."""
    graded = [a for a in attempts if a.passed is not None]
    best = max(graded, key=lambda a: (_ratio(a), -a.attempt_no), default=None)
    waiting = [a for a in attempts if is_waiting(a)]
    return waiting[-1] if waiting and not (best and best.passed) else best


def is_waiting(attempt: ExamAttempt) -> bool:
    """Đã nộp, còn câu tự luận chờ chấm."""
    return attempt.submitted_at is not None and attempt.passed is None


def is_reviewed(attempts: list[ExamAttempt]) -> bool:
    return any(a.reviewed_at is not None for a in attempts)


def can_retake(survey: ExamSurvey, attempts: list[ExamAttempt], assigned: bool) -> bool:
    """Thi lại được ngay bây giờ."""
    return not survey.is_closed and has_retake_right(survey, attempts, assigned)


def has_retake_right(survey: ExamSurvey, attempts: list[ExamAttempt], assigned: bool) -> bool:
    """Còn quyền thi lại, chưa xét kỳ có đang bị khóa hay không (khóa chỉ là tạm dừng).
    assigned = kỳ đang công khai, không lưu trữ và người này còn trong danh sách thi."""
    return (
        assigned
        and survey.allow_retake
        and not survey.is_overdue
        and bool(attempts)
        and all(a.submitted_at is not None for a in attempts)
        and not is_reviewed(attempts)
    )


def finished_out(attempts: list[ExamAttempt]) -> list[AttemptOut]:
    return [
        AttemptOut(attempt_no=a.attempt_no, exam_code=a.exam.code, result=result_out(a))
        for a in attempts
        if a.submitted_at is not None
    ]


def review_questions(db: Session, attempt: ExamAttempt) -> list[ReviewQuestionOut]:
    """Bài làm kèm đáp án đúng, theo thứ tự người thi đã thấy. Dừng thi = giấy trắng nên coi như không chọn gì."""
    result = []
    for question in questions_of(db, attempt):
        chosen = [] if attempt.end_reason is AttemptEnd.STOPPED else attempt.answers.get(str(question.id)) or []
        result.append(
            ReviewQuestionOut(
                id=question.id,
                content=question.content,
                type=question.type,
                options=[
                    ReviewOptionOut(
                        content=question.options[i]["content"],
                        is_correct=question.options[i]["is_correct"],
                        chosen=i in chosen,
                    )
                    for i in option_order_of(attempt, question)
                ],
                essay_answer=(
                    None
                    if question.type is not QuestionType.ESSAY or attempt.end_reason is AttemptEnd.STOPPED
                    else (attempt.essay_answers or {}).get(str(question.id))
                ),
                sample_answer=question.sample_answer,
                is_correct=(
                    bool((attempt.essay_grades or {}).get(str(question.id)))
                    if question.type is QuestionType.ESSAY
                    else is_correct(question, chosen)
                ),
                points=question.points,
            )
        )
    return result


def result_out(attempt: ExamAttempt) -> AttemptResultOut | None:
    if attempt.submitted_at is None:
        return None
    percent = attempt.score * 100 / attempt.total_points if attempt.total_points else Decimal(0)
    return AttemptResultOut(
        end_reason=attempt.end_reason,
        percent=float(percent.quantize(Decimal("0.1"), rounding=ROUND_DOWN)),
        correct_count=attempt.correct_count,
        question_count=len(attempt.question_order),
        essay_count=len(attempt.essay_grades or {}),
        ungraded_count=attempt.ungraded_count,
        score=float(attempt.score),
        total_points=float(attempt.total_points),
        pass_percent=attempt.pass_percent,
        passed=attempt.passed,
        submitted_at=attempt.submitted_at,
        seconds_used=int((attempt.submitted_at - attempt.started_at).total_seconds()),
    )
