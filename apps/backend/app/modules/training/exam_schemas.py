from datetime import date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.common.dates import today_vn
from app.models.personnel import EmployeeStatus, PositionLevel
from app.models.training import ExamKind, ExamStatus, QuestionDifficulty, QuestionType
from app.modules.system_logs.schemas import UtcDateTime
from app.modules.training.schemas import QuestionCategoryOut, QuestionOptionOut

# Khớp EXAM_LIMITS ở apps/frontend/src/types/exam.ts - sửa thì sửa cả 2
MAX_EXAM_NAME = 200  # cột 255: chừa chỗ cho hậu tố " - Đề 01", " (bản sao)"
MAX_PER_DIFFICULTY = 100
MAX_QUESTIONS = MAX_PER_DIFFICULTY * 3
MAX_EXAMS = 50
MAX_POINTS = 1000
MAX_MINUTES = 600

ExamName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_EXAM_NAME)]
PassPercent = Annotated[int, Field(ge=1, le=100)]
Duration = Annotated[int, Field(ge=1, le=MAX_MINUTES)]
QuestionCount = Annotated[int, Field(ge=0, le=MAX_PER_DIFFICULTY)]


class QuestionCountsIn(BaseModel):
    """Số câu mỗi độ khó cho mỗi đề + số đề cần sinh."""

    category_id: int
    easy: QuestionCount = 0
    medium: QuestionCount = 0
    hard: QuestionCount = 0
    # % câu tự luận trong mỗi đề, còn lại là trắc nghiệm. Độ khó ở trên chỉ áp cho phần trắc nghiệm
    essay_percent: int = Field(0, ge=0, le=100)
    exam_count: int = Field(1, ge=1, le=MAX_EXAMS)

    @model_validator(mode="after")
    def _has_question(self):
        if not self.easy + self.medium + self.hard:
            raise ValueError("Phải có ít nhất 1 câu hỏi")
        return self

    @property
    def wanted(self) -> dict[QuestionDifficulty, int]:
        return {
            QuestionDifficulty.EASY: self.easy,
            QuestionDifficulty.MEDIUM: self.medium,
            QuestionDifficulty.HARD: self.hard,
        }


class SurveyCreateIn(QuestionCountsIn):
    """Tạo kỳ khảo sát kèm các đề của kỳ (cùng form với tạo đề trước đây)."""

    name: ExamName
    pass_percent: PassPercent
    duration_minutes: Duration
    due_date: date
    allow_retake: bool = False
    # Người thi chọn ngay lúc tạo; trống = chọn sau
    user_ids: list[int] = Field(default=[], max_length=10000)

    @model_validator(mode="after")
    def _due_not_past(self):
        if self.due_date < today_vn():
            raise ValueError("Hạn làm bài phải từ hôm nay trở đi")
        return self


class SurveySettingsIn(BaseModel):
    name: ExamName
    status: ExamStatus
    pass_percent: PassPercent
    duration_minutes: Duration
    due_date: date | None
    allow_retake: bool


class ExamSettingsIn(BaseModel):
    """Đề chỉ còn tên + số câu phải có; cấu hình thi nằm ở kỳ."""

    name: ExamName
    target_question_count: int = Field(ge=1, le=MAX_QUESTIONS)


class SurveyBriefOut(BaseModel):
    """Kỳ chứa 1 đề, hiện kèm đề."""

    id: int
    code: str
    name: str
    status: ExamStatus
    archived: bool


class ExamSummaryOut(BaseModel):
    id: int
    code: str
    kind: ExamKind
    name: str
    category: QuestionCategoryOut
    survey: SurveyBriefOut
    # Đã có người làm bài: không đổi câu hỏi, điểm, số câu được nữa
    is_locked: bool
    created_at: datetime
    # Khác NULL = đang nằm trong Lưu trữ
    archived_at: UtcDateTime | None
    archived_by_name: str | None
    difficulty_counts: dict[QuestionDifficulty, int]
    question_count: int
    # Trong đó số câu tự luận (cần chấm tay)
    essay_count: int
    # Số câu đề phải có, question_count ít hơn = đề đang thiếu câu
    target_question_count: int
    # Tổng điểm các câu đã cấu hình; unscored_count = số câu chưa cấu hình điểm
    total_points: float
    unscored_count: int
    # Đủ câu + đủ điểm: dùng được khi kỳ công khai
    is_ready: bool


class CategoryBriefOut(BaseModel):
    id: int
    name: str


class SurveySummaryOut(BaseModel):
    id: int
    code: str
    # theory: gồm các đề, người thi tự làm · practice: checklist tiêu chí, người quản lý chấm
    kind: ExamKind = ExamKind.THEORY
    name: str
    status: ExamStatus
    # Lần đầu bấm Công khai = ngày thực hiện
    published_at: UtcDateTime | None = None
    pass_percent: int
    duration_minutes: int
    due_date: date | None
    is_overdue: bool
    allow_retake: bool
    # Đã có người làm bài: không đổi số phút, % đạt, hạn, thi lại, trạng thái được nữa (vẫn thêm / bỏ người thi được)
    is_locked: bool
    # Người quản lý đã khóa kỳ: không ai thi được tới khi mở khóa (khác is_locked = khóa cấu hình)
    is_closed: bool = False
    created_at: datetime
    # Người tạo: ngoài System Admin và CEO, chỉ người này thấy kỳ. NULL = tài khoản đã xóa
    created_by_name: str | None = None
    archived_at: UtcDateTime | None
    archived_by_name: str | None
    # Đề chưa lưu trữ trong kỳ / trong đó đủ điều kiện
    exam_count: int
    ready_exam_count: int
    # Đề (chưa lưu trữ) có câu tự luận -> bài thi phải chấm tay
    essay_exam_count: int = 0
    candidate_count: int
    # Danh mục câu hỏi của các đề chưa lưu trữ trong kỳ (1 kỳ có thể gồm đề của nhiều danh mục)
    categories: list[CategoryBriefOut] = []
    # Chỉ kỳ thực hành
    criteria_count: int = 0
    evaluation_count: int = 0


class SurveyPage(BaseModel):
    items: list[SurveySummaryOut]
    total: int


class ExamArchiveInfoOut(BaseModel):
    item_count: int
    is_restricted: bool
    is_blocked: bool


class ExamPage(BaseModel):
    items: list[ExamSummaryOut]
    total: int


class ExamGenerateOut(BaseModel):
    survey: SurveySummaryOut
    exams: list[ExamSummaryOut]
    # Câu thông báo không đủ câu hỏi, đã chọn bù thế nào, các đề trùng câu... Trống = đủ như yêu cầu
    notices: list[str]


class ExamQuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question_code: str | None
    content: str
    type: QuestionType
    difficulty: QuestionDifficulty
    options: list[QuestionOptionOut]
    sample_answer: str | None
    points: float | None


class CandidateOut(BaseModel):
    """Tài khoản + các thuộc tính dùng để lọc khi chọn người thi."""

    id: int
    username: str
    full_name: str | None
    department_id: int | None
    department_name: str | None
    position_id: int | None
    position_title: str | None
    level: PositionLevel | None
    work_status: EmployeeStatus | None
    start_date: date | None
    is_active: bool


class ExamDetailOut(ExamSummaryOut):
    questions: list[ExamQuestionOut]


class SurveyDetailOut(SurveySummaryOut):
    exams: list[ExamSummaryOut]
    candidates: list[CandidateOut]
    # Người đã làm bài: không bỏ khỏi danh sách thi được
    attempted_user_ids: list[int]


class ExamPointIn(BaseModel):
    id: int
    points: Decimal | None = Field(None, gt=0, le=MAX_POINTS, decimal_places=2)


class ExamPointsIn(BaseModel):
    questions: list[ExamPointIn] = Field(max_length=MAX_QUESTIONS)


class ExamCandidatesIn(BaseModel):
    user_ids: list[int] = Field(max_length=10000)
