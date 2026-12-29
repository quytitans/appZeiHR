"""Kỳ đánh giá thực hành: checklist tiêu chí + các lượt chấm."""

from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.models.training import ExamStatus
from app.modules.system_logs.schemas import UtcDateTime
from app.modules.training.exam_schemas import (
    MAX_POINTS,
    CandidateOut,
    CategoryBriefOut,
    ExamName,
    PassPercent,
    SurveySummaryOut,
)

# Khớp PRACTICE_LIMITS ở apps/frontend/src/types/practice.ts - sửa thì sửa cả 2
MAX_CRITERIA = 100
MAX_CRITERION = 500
MAX_NOTE = 2000
MAX_PERSON_NAME = 255

CriterionText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CRITERION)]


class PracticeCategoryOut(BaseModel):
    id: int
    name: str
    # "Khác": không sửa/xóa được, nhận các kỳ của danh mục bị xóa
    is_default: bool
    # Số kỳ (kể cả kỳ trong Lưu trữ) đang thuộc danh mục
    survey_count: int


class CriterionIn(BaseModel):
    # Có id = tiêu chí đã có (giữ nguyên để không đổi lượt chấm cũ), không có = tiêu chí mới
    id: int | None = None
    content: CriterionText
    points: Decimal = Field(gt=0, le=MAX_POINTS, decimal_places=2)


class PracticeSurveyIn(BaseModel):
    name: ExamName
    category_id: int
    pass_percent: PassPercent
    status: ExamStatus = ExamStatus.DRAFT
    criteria: list[CriterionIn] = Field(min_length=1, max_length=MAX_CRITERIA)


class CriterionOut(BaseModel):
    id: int
    content: str
    points: float


class PracticeDetailOut(SurveySummaryOut):
    category: CategoryBriefOut | None
    criteria: list[CriterionOut]
    total_points: float


class EvaluationIn(BaseModel):
    """Người được chấm: chọn tài khoản (user_id) HOẶC nhập tay họ tên + cơ sở / phòng ban."""

    user_id: int | None = None
    person_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_PERSON_NAME)] | None = None
    department_id: int | None = None
    # Các tiêu chí ĐẠT; tiêu chí không có trong danh sách = không đạt
    achieved_ids: list[int] = Field(default=[], max_length=MAX_CRITERIA)
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_NOTE)] | None = None

    @model_validator(mode="after")
    def _one_person(self):
        if self.user_id is None:
            if not self.person_name:
                raise ValueError("Chọn tài khoản được đánh giá hoặc nhập họ tên")
            if self.department_id is None:
                raise ValueError("Nhập tay thì phải chọn cơ sở / phòng ban")
        elif self.person_name:
            raise ValueError("Chỉ chọn tài khoản hoặc nhập tay, không chọn cả hai")
        return self


class EvaluationItemOut(BaseModel):
    content: str
    points: float
    achieved: bool


class EvaluationOut(BaseModel):
    id: int
    score: float
    total_points: float
    # % tổng điểm, làm tròn xuống 1 số lẻ (như bài thi lý thuyết)
    percent: float
    pass_percent: int
    passed: bool
    note: str | None
    evaluator_name: str | None
    created_at: UtcDateTime
    items: list[EvaluationItemOut]


class PracticeRowOut(BaseModel):
    """1 người được chấm trong kỳ (tài khoản hoặc nhập tay). result = lượt % cao nhất."""

    key: str
    user: CandidateOut | None
    person_name: str
    department_name: str | None
    position_title: str | None
    result: EvaluationOut
    # Mọi lượt chấm, cũ trước
    evaluations: list[EvaluationOut]
