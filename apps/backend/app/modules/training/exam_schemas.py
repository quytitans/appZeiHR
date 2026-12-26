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


class ExamGenerateIn(BaseModel):
    name: ExamName
    category_id: int
    easy: QuestionCount = 0
    medium: QuestionCount = 0
    hard: QuestionCount = 0
    exam_count: int = Field(1, ge=1, le=MAX_EXAMS)
    pass_percent: PassPercent
    duration_minutes: Duration
    due_date: date
    allow_retake: bool = False

    @model_validator(mode="after")
    def _has_question(self):
        if not self.easy + self.medium + self.hard:
            raise ValueError("Phải có ít nhất 1 câu hỏi")
        if self.due_date < today_vn():
            raise ValueError("Hạn làm bài phải từ hôm nay trở đi")
        return self

    @property
    def wanted(self) -> dict[QuestionDifficulty, int]:
        return {
            QuestionDifficulty.EASY: self.easy,
            QuestionDifficulty.MEDIUM: self.medium,
            QuestionDifficulty.HARD: self.hard,
        }


class ExamSettingsIn(BaseModel):
    name: ExamName
    status: ExamStatus
    target_question_count: int = Field(ge=1, le=MAX_QUESTIONS)
    pass_percent: PassPercent
    duration_minutes: Duration
    due_date: date | None
    allow_retake: bool


class ExamSummaryOut(BaseModel):
    id: int
    code: str
    kind: ExamKind
    name: str
    category: QuestionCategoryOut
    status: ExamStatus
    pass_percent: int
    duration_minutes: int
    due_date: date | None
    is_overdue: bool
    allow_retake: bool
    # Đã có người làm bài: không đổi cấu hình, câu hỏi, điểm được nữa
    is_locked: bool
    created_at: datetime
    # Khác NULL = đang nằm trong Lưu trữ
    archived_at: UtcDateTime | None
    archived_by_name: str | None
    difficulty_counts: dict[QuestionDifficulty, int]
    question_count: int
    # Số câu đề phải có, question_count ít hơn = đề đang thiếu câu
    target_question_count: int
    # Tổng điểm các câu đã cấu hình; unscored_count = số câu chưa cấu hình điểm
    total_points: float
    unscored_count: int
    candidate_count: int


class ExamArchiveInfoOut(BaseModel):
    item_count: int
    is_restricted: bool
    is_blocked: bool


class ExamPage(BaseModel):
    items: list[ExamSummaryOut]
    total: int


class ExamGenerateOut(BaseModel):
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
