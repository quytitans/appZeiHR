from datetime import date
from typing import Annotated

from pydantic import BaseModel, Field

from app.models.training import AttemptEnd, ExamKind, QuestionType
from app.modules.system_logs.schemas import UtcDateTime
from app.modules.training.exam_schemas import MAX_QUESTIONS
from app.modules.training.schemas import QuestionCategoryOut


MAX_ESSAY = 5000  # khớp EXAM_LIMITS.essay ở frontend (types/exam.ts)


class AttemptResultOut(BaseModel):
    """Kết quả bài đã nộp. passed = NULL: còn câu tự luận CHỜ CHẤM, khi đó percent / score / correct_count mới chỉ gồm
    phần đã có kết quả, không được hiện như kết quả cuối. percent = % tổng điểm, làm tròn XUỐNG 1 số lẻ để không hiện 50% mà vẫn trượt."""

    end_reason: AttemptEnd
    percent: float
    correct_count: int
    question_count: int
    # Số câu tự luận trong bài / trong đó còn chờ chấm
    essay_count: int
    ungraded_count: int
    score: float
    total_points: float
    pass_percent: int
    passed: bool | None
    seconds_used: int
    submitted_at: UtcDateTime


class AttemptOut(BaseModel):
    """1 lượt đã làm xong."""

    attempt_no: int
    # Đề đã nhận ở lượt này (mỗi lượt trong kỳ có thể là 1 đề khác)
    exam_code: str
    result: AttemptResultOut


class MyExamOut(BaseModel):
    """1 KỲ KHẢO SÁT hiện cho người thi (id, code, name là của kỳ). Không có câu hỏi, đáp án, danh sách người thi khác.
    category / question_count / total_points: của đề đang làm hoặc vừa làm; chưa làm thì của 1 đề trong kỳ (các đề
    thường cùng số câu) - đề thật được chọn ngẫu nhiên lúc bấm bắt đầu."""

    id: int
    code: str
    kind: ExamKind
    name: str
    category: QuestionCategoryOut | None
    question_count: int
    # Số câu tự luận, > 0 thì kết quả chỉ có sau khi được chấm
    essay_count: int = 0
    total_points: float
    # Số đề đủ điều kiện trong kỳ (mỗi lượt nhận ngẫu nhiên 1 đề)
    exam_count: int = 0
    pass_percent: int
    duration_minutes: int
    due_date: date | None
    # Đã qua hạn, không bắt đầu được nữa (đang làm dở thì vẫn làm nốt)
    is_overdue: bool
    # Người quản lý đang khóa kỳ: không bắt đầu / thi lại được, đang làm dở thì vẫn làm nốt
    is_closed: bool = False
    allow_retake: bool
    # Đã bấm bắt đầu, chưa nộp
    in_progress: bool = False
    # Kết quả chính thức: lượt điểm cao nhất trong các lượt đã làm xong
    result: AttemptResultOut | None = None
    attempt_count: int = 0
    # Bấm thi lại được ngay bây giờ (đề cho thi lại, còn hạn, chưa xem lại bài...)
    can_retake: bool = False
    # Xem lại bài là mất quyền thi lại nên phải cảnh báo trước (kể cả khi kỳ đang tạm khóa, vì có thể được mở lại)
    review_ends_retake: bool = False
    # Đã xem lại bài kèm đáp án đúng nên không thi lại được nữa
    reviewed: bool = False


class AttemptQuestionOut(BaseModel):
    """Câu hỏi khi đang làm bài. KHÔNG được thêm is_correct, gợi ý đáp án tự luận hay độ khó, điểm vào đây."""

    id: int
    content: str
    type: QuestionType
    options: list[str]


class MyExamDetailOut(MyExamOut):
    """questions / answers / remaining_seconds chỉ có khi đang làm bài."""

    # Lượt đang làm
    attempt_no: int | None = None
    # Các lượt đã làm xong, cũ trước
    attempts: list[AttemptOut] = []
    questions: list[AttemptQuestionOut] = []
    answers: dict[int, list[int]] = {}
    essays: dict[int, str] = {}
    # Máy chủ giữ giờ; gửi số giây còn lại để không phụ thuộc đồng hồ của thiết bị
    remaining_seconds: float | None = None


class AnswersIn(BaseModel):
    """Các câu vừa đổi (id câu -> vị trí phương án đã chọn). Danh sách rỗng = bỏ trả lời câu đó."""

    answers: dict[int, list[int]] = Field(default={}, max_length=MAX_QUESTIONS)
    # Câu tự luận vừa đổi (id câu -> chữ đã gõ). Rỗng = bỏ trả lời câu đó
    essays: dict[int, Annotated[str, Field(max_length=MAX_ESSAY)]] = Field(default={}, max_length=MAX_QUESTIONS)
    # Lượt mà máy người thi đang mở. Tab cũ của lượt trước không được ghi vào lượt mới
    attempt_no: int | None = None
    # Số lần rời màn hình kể từ lần gửi trước
    leaves: int = Field(default=0, ge=0, le=1000)


class SubmitIn(AnswersIn):
    # True = Dừng thi: nộp giấy trắng
    stop: bool = False


class ReviewIn(BaseModel):
    # NULL = lượt gần nhất
    attempt_no: int | None = None
    # Đã đọc cảnh báo "xem lại bài là không thi lại được nữa"
    confirm: bool = False


class ReviewOptionOut(BaseModel):
    content: str
    is_correct: bool
    chosen: bool


class ReviewQuestionOut(BaseModel):
    id: int
    content: str
    type: QuestionType
    # Đúng thứ tự người thi đã thấy lúc làm
    options: list[ReviewOptionOut]
    # Chỉ câu tự luận: câu trả lời đã nộp, gợi ý đáp án
    essay_answer: str | None = None
    sample_answer: str | None = None
    # Câu tự luận: được chấm Đạt
    is_correct: bool
    points: float | None


class ReviewOut(BaseModel):
    exam: MyExamOut
    attempts: list[AttemptOut]
    attempt_no: int
    result: AttemptResultOut
    questions: list[ReviewQuestionOut]


class AnswersSavedOut(BaseModel):
    # True = bài đã kết thúc (hết giờ, hoặc đã nộp ở thiết bị khác), câu trả lời vừa gửi không được tính
    finished: bool
