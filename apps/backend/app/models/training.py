"""Đào tạo nội bộ: ngân hàng câu hỏi, ngân hàng đề thi."""

import enum
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.common.dates import today_vn
from app.db.base_class import Base, TimestampMixin

DEFAULT_QUESTION_CATEGORY = "Khác"
QUESTION_CODE_PREFIX = "CH"


class QuestionType(str, enum.Enum):
    SINGLE = "single"  # trắc nghiệm, đúng 1 đáp án
    MULTIPLE = "multiple"  # trắc nghiệm, nhiều đáp án đúng
    TRUE_FALSE = "true_false"  # đúng / sai


class QuestionDifficulty(str, enum.Enum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


class QuestionCategory(TimestampMixin, Base):
    """Danh mục câu hỏi, admin tự thêm/sửa/xóa. Luôn có đúng 1 danh mục mặc định "Khác" (migration tạo sẵn):
    không sửa/xóa được, nhận câu hỏi của danh mục bị xóa."""

    __tablename__ = "question_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)


class Question(TimestampMixin, Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # Băm của nội dung đã chuẩn hóa (hoa/thường, khoảng trắng) - DB tự chặn câu hỏi trùng
    content_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    category_id: Mapped[int] = mapped_column(
        ForeignKey("question_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    type: Mapped[QuestionType] = mapped_column(Enum(QuestionType), nullable=False, index=True)
    difficulty: Mapped[QuestionDifficulty] = mapped_column(Enum(QuestionDifficulty), nullable=False, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    category: Mapped[QuestionCategory] = relationship(QuestionCategory, lazy="joined")
    # Đủ phương án + đáp án đúng cho MỌI loại (Đúng / Sai cũng lưu 2 dòng) -> chấm thi dùng chung 1 cách
    options: Mapped[list["QuestionOption"]] = relationship(
        "QuestionOption", lazy="selectin", order_by="QuestionOption.position", cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @property
    def code(self) -> str:
        """Mã câu hỏi (CH0001...) suy từ id tự tăng của DB: không bao giờ trùng, không đổi, không cấp lại mã đã xóa."""
        return f"{QUESTION_CODE_PREFIX}{self.id:04d}"


class QuestionOption(Base):
    """Phương án trả lời. Chỉ API quản trị trả is_correct; API làm bài (attempt_router.py) KHÔNG được trả trường này."""

    __tablename__ = "question_options"

    id: Mapped[int] = mapped_column(primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(String(500), nullable=False)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)


# ---------- Đề thi ----------

class ExamKind(str, enum.Enum):
    THEORY = "theory"  # lý thuyết: câu hỏi lấy từ ngân hàng
    PRACTICE = "practice"  # đánh giá thực hành: chưa làm, mới giữ chỗ


# Mã đề = tiền tố theo loại + id. 2 loại chung 1 dãy số nên số không bao giờ trùng nhau
# Quá hạn: người thi còn thấy đề (ghi rõ đã quá hạn) thêm bấy nhiêu ngày rồi mới ẩn
OVERDUE_VISIBLE = timedelta(days=1)

EXAM_CODE_PREFIXES = {ExamKind.THEORY: "LT", ExamKind.PRACTICE: "TH"}


class ExamStatus(str, enum.Enum):
    DRAFT = "draft"  # đề vừa tạo, người thi chưa thấy
    PUBLISHED = "published"  # người thi thấy đề


exam_candidates = Table(
    "exam_candidates",
    Base.metadata,
    Column("exam_id", ForeignKey("exams.id", ondelete="CASCADE"), primary_key=True),
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True),
)


class Exam(TimestampMixin, Base):
    __tablename__ = "exams"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[ExamKind] = mapped_column(Enum(ExamKind), default=ExamKind.THEORY, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category_id: Mapped[int] = mapped_column(
        ForeignKey("question_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    status: Mapped[ExamStatus] = mapped_column(Enum(ExamStatus), default=ExamStatus.DRAFT, nullable=False)
    # Số câu đề phải có; thiếu thì chưa công khai được (lúc tạo ngân hàng có thể không đủ câu)
    target_question_count: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    # Đạt khi đúng từ bao nhiêu % tổng điểm của đề (1-100)
    pass_percent: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    # Thời gian làm bài, phút
    duration_minutes: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    # Ngày cuối được bắt đầu làm bài, tính hết ngày theo giờ VN. NULL = đề cũ chưa đặt hạn
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Được thi lại tới khi hết hạn (kết quả lấy lần cao nhất) hay chỉ thi 1 lần
    allow_retake: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # Đã xóa = nằm trong Lưu trữ (UTC). Đề không bao giờ bị xóa hẳn, bài làm và kết quả vẫn còn
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    archived_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    archived_by: Mapped["User | None"] = relationship("User", foreign_keys=[archived_by_id])
    category: Mapped[QuestionCategory] = relationship(QuestionCategory, lazy="joined")
    questions: Mapped[list["ExamQuestion"]] = relationship(
        "ExamQuestion", order_by="ExamQuestion.position", cascade="all, delete-orphan", passive_deletes=True
    )
    # Tài khoản được chọn vào danh sách thi (danh sách cố định, không phải quy tắc tự cập nhật)
    candidates: Mapped[list["User"]] = relationship("User", secondary=exam_candidates, passive_deletes=True)

    @property
    def code(self) -> str:
        return f"{EXAM_CODE_PREFIXES[self.kind]}{self.id:04d}"

    @property
    def is_overdue(self) -> bool:
        return self.due_date is not None and self.due_date < today_vn()


class ExamQuestion(Base):
    """BẢN SAO câu hỏi tại lúc tạo đề: sửa / xóa câu trong ngân hàng không làm đổi đề đã tạo.
    options có is_correct - API làm bài (attempt_router.py) KHÔNG được trả trường này."""

    __tablename__ = "exam_questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    exam_id: Mapped[int] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), nullable=False, index=True)
    # Câu gốc trong ngân hàng, NULL khi câu gốc đã bị xóa
    question_id: Mapped[int | None] = mapped_column(
        ForeignKey("questions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[QuestionType] = mapped_column(Enum(QuestionType), nullable=False)
    difficulty: Mapped[QuestionDifficulty] = mapped_column(Enum(QuestionDifficulty), nullable=False)
    options: Mapped[list[dict]] = mapped_column(JSON, nullable=False)  # [{"content": ..., "is_correct": ...}]
    # Điểm khi trả lời đúng, NULL = chưa cấu hình
    points: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)

    @property
    def question_code(self) -> str | None:
        return f"{QUESTION_CODE_PREFIX}{self.question_id:04d}" if self.question_id else None


class AttemptEnd(str, enum.Enum):
    SUBMITTED = "submitted"  # trả lời hết rồi bấm Nộp bài
    STOPPED = "stopped"  # bấm Dừng thi = nộp giấy trắng, 0 điểm
    TIMED_OUT = "timed_out"  # hết giờ, chấm các câu đã trả lời


class ExamAttempt(Base):
    """1 lượt làm bài của 1 người thi; đề cho thi lại thì 1 người có nhiều lượt. Mọi mốc giờ là UTC.
    Kết quả chốt lúc nộp: sau đó sửa điểm / tỉ lệ đạt của đề không làm đổi bài đã nộp."""

    __tablename__ = "exam_attempts"
    __table_args__ = (UniqueConstraint("exam_id", "user_id", "attempt_no", name="uq_exam_attempts_exam_user_no"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    exam_id: Mapped[int] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    attempt_no: Mapped[int] = mapped_column(SmallInteger, default=1, server_default="1", nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    # Chốt lúc bắt đầu: đổi thời gian của đề không ảnh hưởng người đang thi
    deadline_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    # Thứ tự câu hỏi riêng của người này: [exam_questions.id, ...]
    question_order: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    # Thứ tự phương án riêng: {"<exam_questions.id>": [vị trí gốc của phương án hiện ở dòng 1, dòng 2...]}.
    # NULL = giữ nguyên thứ tự gốc (bài làm trước khi có xáo trộn)
    option_order: Mapped[dict[str, list[int]] | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    # {"<exam_questions.id>": [vị trí GỐC của phương án đã chọn, từ 0]}, chỉ chứa câu đã trả lời
    answers: Mapped[dict[str, list[int]]] = mapped_column(JSON, nullable=False)

    # NULL = đang làm
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    end_reason: Mapped[AttemptEnd | None] = mapped_column(Enum(AttemptEnd), nullable=True)
    correct_count: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    score: Mapped[Decimal | None] = mapped_column(Numeric(9, 2), nullable=True)
    total_points: Mapped[Decimal | None] = mapped_column(Numeric(9, 2), nullable=True)
    pass_percent: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    passed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    # Số lần rời màn hình làm bài, do máy người thi báo: chỉ để tham khảo, không ảnh hưởng kết quả
    leave_count: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0", nullable=False)
    # Lần đầu người thi xem lại bài kèm đáp án đúng. Khác NULL ở bất kỳ lượt nào = không được thi lại nữa
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    exam: Mapped[Exam] = relationship(Exam)
