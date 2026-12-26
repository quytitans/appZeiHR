from datetime import date

from pydantic import BaseModel, Field

from app.models.training import AttemptEnd, ExamKind, QuestionType
from app.modules.system_logs.schemas import UtcDateTime
from app.modules.training.exam_schemas import MAX_QUESTIONS
from app.modules.training.schemas import QuestionCategoryOut


class AttemptResultOut(BaseModel):
    """Kết quả đã chốt. percent = % tổng điểm, làm tròn XUỐNG 1 số lẻ để không hiện 50% mà vẫn trượt."""

    end_reason: AttemptEnd
    percent: float
    correct_count: int
    question_count: int
    score: float
    total_points: float
    pass_percent: int
    passed: bool
    seconds_used: int
    submitted_at: UtcDateTime


class MyExamOut(BaseModel):
    """Đề thi hiện cho người thi. Không có câu hỏi, đáp án, danh sách người thi khác."""

    id: int
    code: str
    kind: ExamKind
    name: str
    category: QuestionCategoryOut
    question_count: int
    total_points: float
    pass_percent: int
    duration_minutes: int
    due_date: date | None
    # Đã qua hạn, không bắt đầu được nữa (đang làm dở thì vẫn làm nốt)
    is_overdue: bool
    # Đã bấm bắt đầu, chưa nộp
    in_progress: bool = False
    result: AttemptResultOut | None = None


class AttemptQuestionOut(BaseModel):
    """Câu hỏi khi đang làm bài. KHÔNG được thêm is_correct hay độ khó, điểm của phương án vào đây."""

    id: int
    content: str
    type: QuestionType
    options: list[str]


class MyExamDetailOut(MyExamOut):
    """questions / answers / remaining_seconds chỉ có khi đang làm bài."""

    questions: list[AttemptQuestionOut] = []
    answers: dict[int, list[int]] = {}
    # Máy chủ giữ giờ; gửi số giây còn lại để không phụ thuộc đồng hồ của thiết bị
    remaining_seconds: float | None = None


class AnswersIn(BaseModel):
    """Các câu vừa đổi (id câu -> vị trí phương án đã chọn). Danh sách rỗng = bỏ trả lời câu đó."""

    answers: dict[int, list[int]] = Field(default={}, max_length=MAX_QUESTIONS)


class SubmitIn(AnswersIn):
    # True = Dừng thi: nộp giấy trắng
    stop: bool = False


class AnswersSavedOut(BaseModel):
    # True = bài đã kết thúc (hết giờ, hoặc đã nộp ở thiết bị khác), câu trả lời vừa gửi không được tính
    finished: bool
