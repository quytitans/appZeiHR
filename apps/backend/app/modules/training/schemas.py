from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.models.training import QuestionDifficulty, QuestionType

MAX_CONTENT = 2000
MAX_CATEGORY = 255
MAX_OPTION = 500
MAX_SAMPLE_ANSWER = 2000


class QuestionCategoryIn(BaseModel):
    """Dùng cho cả thêm mới và đổi tên danh mục."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CATEGORY)]


class QuestionCategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    # Danh mục "Khác": không sửa/xóa được, nhận câu hỏi của danh mục bị xóa
    is_default: bool


class QuestionCategoryWithCountOut(QuestionCategoryOut):
    question_count: int
    # Chỉ câu trắc nghiệm: tạo đề chọn trắc nghiệm theo độ khó, tự luận thì không xét độ khó
    difficulty_counts: dict[QuestionDifficulty, int]
    essay_count: int


class QuestionCategoryDeleteOut(BaseModel):
    moved_count: int
    default_category_name: str


class QuestionOptionIn(BaseModel):
    content: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_OPTION)]
    is_correct: bool = False


class QuestionOptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    content: str
    is_correct: bool


class QuestionIn(BaseModel):
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CONTENT)]
    category_id: int
    difficulty: QuestionDifficulty
    type: QuestionType
    # Số phương án / số đáp án đúng theo từng loại: service.check_options
    options: list[QuestionOptionIn] = Field(default=[], max_length=20)
    # Gợi ý đáp án cho người chấm, chỉ câu tự luận (loại khác gửi lên thì bỏ qua)
    sample_answer: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_SAMPLE_ANSWER)] | None = None


class QuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    content: str
    category: QuestionCategoryOut
    difficulty: QuestionDifficulty
    type: QuestionType
    options: list[QuestionOptionOut]
    sample_answer: str | None


class QuestionPage(BaseModel):
    items: list[QuestionOut]
    total: int


class QuestionImportRow(BaseModel):
    row_number: int
    content: str
    category: str
    # Danh mục chưa có, sẽ được tạo khi nhập
    is_new_category: bool = False
    difficulty: QuestionDifficulty | None = None
    type: QuestionType | None = None
    options: list[QuestionOptionIn] = []
    sample_answer: str | None = None
    status: Literal["new", "exists", "error"]
    message: str | None = None


class QuestionImportPreview(BaseModel):
    rows: list[QuestionImportRow]
    new_categories: list[str] = Field(description="Danh mục sẽ được tạo thêm")


class QuestionImportResult(BaseModel):
    created: int
    skipped: int
    errors: int


# ---------- Thao tác hàng loạt (chọn nhiều dòng trong bảng) ----------

MAX_BULK = 200


class BulkIdsIn(BaseModel):
    """Các dòng đã tick; trùng thì bỏ, giữ thứ tự."""

    ids: list[int] = Field(min_length=1, max_length=MAX_BULK)

    @field_validator("ids")
    @classmethod
    def _unique(cls, value: list[int]) -> list[int]:
        return list(dict.fromkeys(value))


class BulkSkipOut(BaseModel):
    code: str
    reason: str


class BulkResultOut(BaseModel):
    """done: số dòng đã xử lý; skipped: dòng không làm được kèm lý do (vd kỳ chưa đủ điều kiện công khai)."""

    done: int
    skipped: list[BulkSkipOut] = []


class QuestionBulkUpdateIn(BulkIdsIn):
    category_id: int | None = None
    difficulty: QuestionDifficulty | None = None

    @model_validator(mode="after")
    def _something(self):
        if self.category_id is None and self.difficulty is None:
            raise ValueError("Chọn danh mục hoặc độ khó cần đổi")
        return self
