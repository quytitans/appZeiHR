"""Dữ liệu TEST cho Đào tạo nội bộ có câu tự luận - CHỈ chạy ở máy local (APP_ENV=local), DB dev/product thì dừng.

Chạy:
    docker compose exec backend python scripts/seed_training_essay.py           # tạo (có rồi thì xóa bản cũ, tạo lại)
    docker compose exec backend python scripts/seed_training_essay.py --clean   # xóa hết dữ liệu TEST này

Mọi thứ tạo ra có tên bắt đầu bằng "[TEST]"; xóa cũng chỉ xóa đúng các mục đó. Đi qua chính các hàm API (tạo kỳ, nộp bài,
chấm...) nên dữ liệu đúng như người dùng thao tác thật. Gồm:
- 1 danh mục 12 câu trắc nghiệm + 6 câu tự luận.
- Kỳ A: 30% tự luận, được thi lại, nhiều bài đang CHỜ CHẤM. Tài khoản admin có trong danh sách, chưa làm.
- Kỳ B: toàn tự luận, thực hiện từ tháng trước, đã chấm xong.
- Kỳ C: do 1 người quản lý khác tạo (để thử "ai tạo người đó thấy"). Người này được thêm quyền quản lý Đào tạo nội bộ;
  --clean gỡ lại nếu chính script đã thêm.
- Kỳ D: bản nháp. Kỳ E: đánh giá thực hành.
- Kỳ F, G: giao cho MỌI tài khoản đang hoạt động, chưa ai làm -> ai cũng có "Bài cần làm".
- Kỳ H, I, K: mọi tài khoản đều đã có kết quả (Đạt / Không đạt, rải trong 3 tháng) -> ai cũng có "Các kỳ đã tham gia".
"""

import os
import sys
from datetime import timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import delete, insert, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.access import module_access_users
from app.models.personnel import Employee
from app.models.training import (
    Exam,
    ExamAttempt,
    ExamStatus,
    ExamSurvey,
    PracticeCategory,
    PracticeEvaluation,
    Question,
    QuestionCategory,
    QuestionType,
)
from app.models.user import PRIMARY_ADMIN_USERNAME, User
from app.common.access import sees_all_surveys
from app.modules.training import attempt_router, attempt_service, exam_router, practice_router, router, survey_router
from app.modules.training.attempt_schemas import SubmitIn
from app.modules.training.exam_schemas import ExamPointsIn, SurveyCreateIn, SurveySettingsIn, today_vn
from app.modules.training.practice_schemas import EvaluationIn, PracticeSurveyIn
from app.modules.training.schemas import QuestionIn

PREFIX = "[TEST]"
CATEGORY = f"{PREFIX} An toàn, phục vụ khách hàng"
# Ghi chú trong tên kỳ C để --clean biết script đã thêm quyền quản lý cho người tạo
GRANTED = "(quyền quản lý do seed thêm)"

# (câu hỏi, đáp án đúng, các đáp án sai)
CHOICES = {
    "easy": [
        ("Khi phát hiện cháy, việc cần làm đầu tiên là gì?", "Báo động cho mọi người xung quanh", ["Thu dọn đồ cá nhân", "Chụp ảnh gửi quản lý", "Mở hết cửa sổ"]),
        ("Số điện thoại gọi cứu hỏa ở Việt Nam là số nào?", "114", ["113", "115", "119"]),
        ("Số điện thoại gọi cấp cứu y tế ở Việt Nam là số nào?", "115", ["113", "114", "111"]),
        ("Khi thoát nạn trong tòa nhà đang cháy nên đi lối nào?", "Cầu thang bộ thoát hiểm", ["Thang máy", "Ban công", "Chờ trong phòng"]),
        ("Khi khách hàng tới quầy, nhân viên nên làm gì trước tiên?", "Chào hỏi và hỏi nhu cầu của khách", ["Yêu cầu thanh toán", "Đưa bảng giá", "Tiếp tục việc đang làm"]),
        ("Khi khách hàng phàn nàn, thái độ nào là phù hợp?", "Lắng nghe hết ý kiến của khách", ["Giải thích ngay để khách hiểu", "Chuyển cho người khác", "Im lặng"]),
    ],
    "medium": [
        ("Bình CO2 phù hợp nhất với loại đám cháy nào?", "Cháy thiết bị điện", ["Cháy gỗ ngoài trời", "Cháy kim loại kiềm", "Cháy rác diện rộng"]),
        ("Khi di chuyển trong khói cần làm gì?", "Cúi thấp, dùng khăn ướt che mũi miệng", ["Chạy thẳng người thật nhanh", "Nín thở và đứng yên", "Bật quạt cho tan khói"]),
        ("Thông tin sức khỏe của khách hàng được chia sẻ khi nào?", "Khi khách đồng ý hoặc pháp luật yêu cầu", ["Khi đồng nghiệp hỏi", "Khi đăng bài quảng cáo", "Khi người nhà gọi điện"]),
    ],
    "hard": [
        ("Kim áp kế trên bình bột nằm ở vạch đỏ nghĩa là gì?", "Bình thiếu áp, cần nạp lại", ["Bình còn đầy", "Bình đang quá nóng", "Bình mới sản xuất"]),
        ("Vì sao không dùng nước để chữa đám cháy dầu mỡ?", "Dầu nổi trên nước làm cháy lan rộng", ["Nước làm hỏng thiết bị", "Nước bay hơi quá nhanh", "Nước làm giảm oxy"]),
        ("Khoảng cách phun bình bột vào gốc lửa nên là bao nhiêu?", "Khoảng 1,5 đến 2 mét", ["Sát gốc lửa", "Khoảng 5 đến 6 mét", "Trên 8 mét"]),
    ],
}
ESSAYS = [
    ("medium", "Trình bày các bước sử dụng bình chữa cháy xách tay dạng bột.", "Rút chốt an toàn; đứng đầu hướng gió; hướng vòi vào gốc lửa; bóp cò và quét ngang tới khi lửa tắt."),
    ("medium", "Khách hàng bị chóng mặt, ngã tại sảnh. Bạn sẽ xử lý thế nào trong 5 phút đầu tiên?", "Gọi hỗ trợ y tế; kiểm tra tỉnh táo, hô hấp; không di chuyển mạnh; giữ thoáng; báo quản lý và ghi nhận sự việc."),
    ("easy", "Hãy viết lời xin lỗi khách hàng đã phải chờ quá 30 phút so với lịch hẹn.", "Có lời xin lỗi, nêu lý do ngắn gọn, đưa ra hướng giải quyết và thời gian cụ thể."),
    ("hard", "Nêu một tình huống có nguy cơ cháy nổ tại nơi bạn làm việc và cách phòng tránh.", None),
    ("easy", "Theo bạn, điều gì làm khách hàng muốn quay lại? Nêu một ví dụ bạn đã gặp.", None),
    ("hard", "Đồng nghiệp gửi thông tin hồ sơ của khách vào nhóm chat chung. Bạn xử lý ra sao?", "Nhắc thu hồi ngay; báo quản lý; giải thích quy định bảo mật; ghi nhận để tránh lặp lại."),
]
ANSWERS = [
    "Em bình tĩnh quan sát, báo cho người phụ trách rồi làm theo đúng quy trình đã được hướng dẫn. Xong việc em ghi lại để rút kinh nghiệm.",
    "Đầu tiên đảm bảo an toàn cho mọi người xung quanh, sau đó xử lý từng bước và báo cáo kết quả cho quản lý.",
    "Em chưa nắm rõ phần này.",
]


def clean(db: Session) -> None:
    surveys = select(ExamSurvey.id).where(ExamSurvey.name.startswith(PREFIX))
    survey_ids = list(db.scalars(surveys))
    granted = db.scalars(select(ExamSurvey.created_by_id).where(ExamSurvey.id.in_(survey_ids), ExamSurvey.name.contains(GRANTED)))
    if user_ids := [i for i in granted if i]:
        db.execute(
            delete(module_access_users).where(
                module_access_users.c.module_key == "training", module_access_users.c.user_id.in_(user_ids)
            )
        )
    db.execute(delete(ExamAttempt).where(ExamAttempt.survey_id.in_(survey_ids)))
    db.execute(delete(Exam).where(Exam.survey_id.in_(survey_ids)))
    db.execute(delete(ExamSurvey).where(ExamSurvey.id.in_(survey_ids)))
    category_id = db.scalar(select(QuestionCategory.id).where(QuestionCategory.name == CATEGORY))
    if category_id:
        db.execute(delete(Question).where(Question.category_id == category_id))
        # Đề thật (không phải [TEST]) đã dùng danh mục này thì giữ danh mục lại
        if not db.scalar(select(Exam.id).where(Exam.category_id == category_id).limit(1)):
            db.execute(delete(QuestionCategory).where(QuestionCategory.id == category_id))
    db.commit()
    print(f"Đã xóa {len(survey_ids)} kỳ {PREFIX} cũ")


def add_survey(db: Session, user: User, category_id: int, name: str, people: list[User], publish=True, **config) -> int:
    payload = {
        "name": f"{PREFIX} {name}",
        "category_id": category_id,
        "pass_percent": 70,
        "duration_minutes": 30,
        "due_date": today_vn() + timedelta(days=14),
        "user_ids": [p.id for p in people],
        **config,
    }
    out = survey_router.create_survey(SurveyCreateIn(**payload), db, user)
    for exam in out.exams:
        questions = db.get(Exam, exam.id).questions
        points = [{"id": q.id, "points": 10} for q in questions]
        exam_router.update_points(exam.id, ExamPointsIn(questions=points), db)
    if publish:
        keys = ("name", "pass_percent", "duration_minutes", "due_date")
        settings_in = SurveySettingsIn(
            **{k: payload[k] for k in keys}, allow_retake=config.get("allow_retake", False), status=ExamStatus.PUBLISHED
        )
        survey_router.update_survey(out.survey.id, settings_in, db)
    return out.survey.id


def backdate(db: Session, survey_id: int, days: int) -> None:
    """Dời cả kỳ, các bài làm và lượt chấm về trước `days` ngày để có dữ liệu nhiều tháng mà lọc."""
    back = timedelta(days=days)
    survey = db.get(ExamSurvey, survey_id)
    rows = [(survey, ("created_at", "published_at"))]
    rows += [
        (a, ("started_at", "submitted_at", "deadline_at", "graded_at"))
        for a in db.query(ExamAttempt).filter(ExamAttempt.survey_id == survey_id)
    ]
    rows += [(e, ("created_at",)) for e in db.query(PracticeEvaluation).filter(PracticeEvaluation.survey_id == survey_id)]
    for row, fields in rows:
        for field in fields:
            if value := getattr(row, field):
                setattr(row, field, value - back)
    db.commit()


def seed_everyone(db: Session, admin: User, category_id: int) -> int:
    """Mọi tài khoản đang hoạt động (kể cả admin, CEO) đều có 2 bài cần làm + 3 kỳ đã tham gia."""
    everyone = db.query(User).filter(User.is_active).order_by(User.id).all()
    add_survey(
        db, admin, category_id, "Kỳ F: bài cần làm, có tự luận", everyone,
        easy=3, medium=1, hard=1, essay_percent=40, exam_count=2, allow_retake=True,
    )
    add_survey(
        db, admin, category_id, "Kỳ G: bài cần làm, sắp hết hạn", everyone,
        easy=3, medium=2, hard=0, exam_count=1, duration_minutes=10, due_date=today_vn() + timedelta(days=1),
    )
    h = add_survey(
        db, admin, category_id, "Kỳ H: trắc nghiệm an toàn", everyone,
        easy=3, medium=1, hard=1, exam_count=1, pass_percent=60, allow_retake=True,
    )
    i = add_survey(
        db, admin, category_id, "Kỳ I: tự luận đã chấm", everyone,
        easy=2, medium=1, hard=1, essay_percent=50, exam_count=1, pass_percent=50,
    )
    k = add_practice(db, admin, "Kỳ K: thực hành sơ cứu")
    for index, person in enumerate(everyone):
        take(db, h, person, wrong=index % 4, answer=0, grades=[], grader=admin)
        take(db, i, person, wrong=index % 2, answer=index, grades=[index % 3 != 0, index % 5 != 0], grader=admin)
        achieved = k.criteria[: 1 + index % 3]
        practice_router.create_evaluation(
            k.id, EvaluationIn(user_id=person.id, achieved_ids=[c.id for c in achieved]), db, admin
        )
    backdate(db, h, 12)
    backdate(db, i, 40)
    backdate(db, k.id, 75)
    return len(everyone)


def add_practice(db: Session, admin: User, name: str):
    return practice_router.create_practice(
        PracticeSurveyIn(
            name=f"{PREFIX} {name}",
            category_id=db.query(PracticeCategory).filter(PracticeCategory.is_default).one().id,
            pass_percent=60,
            status=ExamStatus.PUBLISHED,
            criteria=[
                {"content": "Chào hỏi, giới thiệu tên", "points": 3},
                {"content": "Hỏi và xác nhận tình trạng", "points": 3},
                {"content": "Hướng dẫn, xử lý đúng quy trình", "points": 4},
            ],
        ),
        db,
        admin,
    )


def take(db: Session, survey_id: int, user: User, wrong: int, answer: int, grades: list[bool], grader: User) -> None:
    """1 người làm bài: sai `wrong` câu trắc nghiệm đầu; chấm lần lượt theo `grades`, thiếu thì để chờ chấm."""
    attempt_router.start_exam(survey_id, db, user)
    attempt = attempt_service.attempts_of(db, survey_id, user.id)[-1]
    questions = attempt_service.questions_of(db, attempt)
    choices = [q for q in questions if q.type is not QuestionType.ESSAY]
    essays = [q for q in questions if q.type is QuestionType.ESSAY]
    answers = {}
    for index, question in enumerate(choices):
        order = attempt_service.option_order_of(attempt, question)
        # Vị trí hiển thị của các phương án đúng / sai
        right = [at for at, original in enumerate(order) if question.options[original]["is_correct"]]
        answers[question.id] = [next(at for at in range(len(order)) if at not in right)] if index < wrong else right
    attempt_router.submit_exam(
        survey_id,
        SubmitIn(
            answers=answers,
            essays={q.id: ANSWERS[(answer + n) % len(ANSWERS)] for n, q in enumerate(essays)},
            attempt_no=attempt.attempt_no,
            stop=False,
        ),
        db,
        user,
    )
    for question, passed in zip(essays, grades):
        attempt_service.grade_essay(attempt, questions, question.id, passed, grader.id)
    db.commit()


def seed(db: Session) -> None:
    admin = db.query(User).filter(User.username == PRIMARY_ADMIN_USERNAME).one()
    staff = (
        db.query(User)
        .join(Employee, User.employee)
        .filter(User.is_active, Employee.position_id.is_not(None))
        .order_by(User.id)
        .all()
    )
    staff = [u for u in staff if not sees_all_surveys(u)]
    managers = set(db.scalars(select(module_access_users.c.user_id).where(module_access_users.c.module_key == "training")))
    if len(staff) < 9:
        raise SystemExit("Cần ít nhất 9 tài khoản nhân viên có chức danh (không tính admin, CEO).")
    manager = next((u for u in staff if u.id in managers), staff[0])
    people = [u for u in staff if u is not manager][:8]
    granted = manager.id not in managers
    if granted:
        db.execute(insert(module_access_users).values(module_key="training", user_id=manager.id))

    category = QuestionCategory(name=CATEGORY)
    db.add(category)
    db.commit()
    for difficulty, items in CHOICES.items():
        for content, right, wrongs in items:
            options = [{"content": right, "is_correct": True}, *({"content": w, "is_correct": False} for w in wrongs)]
            router.create_question(
                QuestionIn(content=content, category_id=category.id, difficulty=difficulty, type="single", options=options), db, admin
            )
    for difficulty, content, sample in ESSAYS:
        router.create_question(
            QuestionIn(content=content, category_id=category.id, difficulty=difficulty, type="essay", sample_answer=sample), db, admin
        )

    # Kỳ A: 7 câu trắc nghiệm + 3 câu tự luận; 5 người chờ chấm, 1 đạt, 1 không đạt, people[7] + admin chưa làm
    a = add_survey(
        db, admin, category.id, "Kỳ A: có tự luận, đang chờ chấm", [admin, *people],
        easy=5, medium=3, hard=2, essay_percent=30, exam_count=2, allow_retake=True,
    )
    for index, person in enumerate(people[:5]):
        take(db, a, person, wrong=index % 3, answer=index, grades=[True] if index == 4 else [], grader=admin)
    take(db, a, people[5], wrong=1, answer=0, grades=[True, True, False], grader=admin)
    take(db, a, people[6], wrong=4, answer=2, grades=[False, False, True], grader=admin)

    # Kỳ B: toàn tự luận, làm từ tháng trước, đã chấm hết
    b = add_survey(
        db, admin, category.id, "Kỳ B: toàn tự luận, tháng trước", people[:4],
        easy=2, medium=2, hard=0, essay_percent=100, exam_count=1, pass_percent=50,
    )
    for index, person in enumerate(people[:4]):
        take(db, b, person, wrong=0, answer=index, grades=[True, index % 2 == 0, index == 0, index < 2], grader=admin)
    backdate(db, b, 35)

    # Kỳ C: người quản lý khác tạo, 1 bài chờ chấm; people[1..3] còn bài cần làm
    c = add_survey(
        db, manager, category.id, f"Kỳ C: người quản lý khác tạo{f' {GRANTED}' if granted else ''}", people[:4],
        easy=3, medium=1, hard=1, essay_percent=20, exam_count=1,
    )
    take(db, c, people[0], wrong=0, answer=1, grades=[], grader=manager)

    add_survey(
        db, admin, category.id, "Kỳ D: bản nháp nửa tự luận", [], publish=False,
        easy=4, medium=4, hard=0, essay_percent=50, exam_count=1,
    )

    practice = add_practice(db, admin, "Kỳ E: thực hành đón tiếp khách hàng")
    criteria = [c.id for c in practice.criteria]
    for person, achieved in ((people[0], criteria[:1]), (people[0], criteria), (people[1], criteria[:1]), (people[2], criteria[1:])):
        practice_router.create_evaluation(practice.id, EvaluationIn(user_id=person.id, achieved_ids=achieved), db, admin)

    total = seed_everyone(db, admin, category.id)
    print(f"Mọi tài khoản đang hoạt động ({total}) đều có bài cần làm và kỳ đã tham gia.")
    print("Đã tạo 10 kỳ [TEST]. Tài khoản để thử (đăng nhập bằng chuyển tài khoản ở local hoặc xem bằng View By):")
    print(f"  Người quản lý, chỉ thấy kỳ C: {manager.username}")
    print(f"  Người thi có đủ loại kết quả:  {people[0].username}")
    print(f"  Người thi còn bài cần làm:     {people[1].username}, {people[7].username}, {admin.username}")


def main() -> None:
    if not settings.is_local:
        raise SystemExit(f"Dữ liệu TEST, chỉ chạy ở local (đang là APP_ENV={settings.APP_ENV}).")
    with SessionLocal() as db:
        clean(db)
        if "--clean" not in sys.argv:
            seed(db)


if __name__ == "__main__":
    main()
