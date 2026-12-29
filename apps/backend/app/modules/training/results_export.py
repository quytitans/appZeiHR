"""Xuất Excel kết quả đánh giá của các kỳ / các nhân sự đã chọn: trang Tổng hợp (mỗi kỳ hoặc mỗi người 1 dòng) + Chi tiết
(mỗi người trong mỗi kỳ 1 dòng).
Tạo trong bộ nhớ, không ghi ra đĩa."""

import io
from collections import Counter
from datetime import datetime, timezone

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.common.dates import VN_TIMEZONE

OUTCOME_LABELS = {"passed": "Đạt", "failed": "Không đạt", "pending": "Chờ chấm", "in_progress": "Đang làm", "not_started": "Chưa làm"}
KIND_LABELS = {"theory": "Lý thuyết", "practice": "Thực hành"}

SUMMARY_COLUMNS = [
    ("Mã kỳ", 10), ("Tên kỳ khảo sát", 40), ("Loại", 11), ("Danh mục", 26), ("Đối tượng (chức danh)", 30),
    ("Cơ sở, phòng ban", 30), ("Ngày thực hiện", 14), ("Đạt từ (%)", 10), ("Số người", 10), ("Đạt", 8),
    ("Không đạt", 10), ("Chờ chấm", 10), ("Đang làm", 10), ("Chưa làm", 10), ("Tỉ lệ đạt (%)", 12),
]
PEOPLE_COLUMNS = [
    ("Họ tên", 28), ("Tài khoản", 16), ("Chức danh", 24), ("Cơ sở, phòng ban", 26), ("Số kỳ", 8), ("Đạt", 8),
    ("Không đạt", 10), ("Chờ chấm", 10), ("Đang làm", 10), ("Chưa làm", 10), ("Tỉ lệ đạt (%)", 12),
]
DETAIL_COLUMNS = [
    ("Mã kỳ", 10), ("Tên kỳ khảo sát", 36), ("Loại", 11), ("Họ tên", 26), ("Tài khoản", 16), ("Chức danh", 24),
    ("Cơ sở, phòng ban", 26), ("Kết quả", 11), ("Điểm", 12), ("%", 8), ("Số lần", 8), ("Ngày (lần tính)", 17),
    ("Đề / Người chấm", 20),
]


def _vn(value: datetime | None) -> str:
    """Giờ lưu trong DB là UTC không kèm múi giờ."""
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(VN_TIMEZONE).strftime("%d/%m/%Y %H:%M")


def _points(score: float, total: float) -> str:
    def fmt(x: float) -> str:
        return f"{x:g}".replace(".", ",")

    return f"{fmt(score)}/{fmt(total)}"


def _sheet(workbook: Workbook, title: str, columns: list[tuple[str, int]], rows: list[list], first: bool) -> None:
    sheet = workbook.active if first else workbook.create_sheet()
    sheet.title = title
    sheet.append(["STT"] + [name for name, _ in columns])
    fill = PatternFill("solid", fgColor="21408F")  # navy thương hiệu (brand-700)
    for cell in sheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = fill
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    for index, row in enumerate(rows, start=1):
        sheet.append([index] + row)
    sheet.column_dimensions["A"].width = 6
    for i, (_, width) in enumerate(columns, start=2):
        sheet.column_dimensions[get_column_letter(i)].width = width
    sheet.freeze_panes = "C2"
    if rows:
        sheet.auto_filter.ref = sheet.dimensions


def _detail_row(survey, row) -> list:
    """1 người trong 1 kỳ. survey: ExamSurveySummaryOut | SurveyRefOut; row: ExamResultRowOut | PracticeRowOut."""
    kind = survey.kind.value
    head = [survey.code, survey.name, KIND_LABELS[kind]]
    if kind == "practice":
        best = row.result
        return head + [
            row.person_name,
            row.user.username if row.user else "(nhập tay)",
            row.position_title or "",
            row.department_name or "",
            "Đạt" if best.passed else "Không đạt",
            _points(best.score, best.total_points),
            best.percent,
            len(row.evaluations),
            _vn(best.created_at),
            best.evaluator_name or "",
        ]
    user, result = row.user, row.result
    # Chờ chấm tự luận: điểm mới tính phần trắc nghiệm, không ghi ra như kết quả cuối
    final = result if result and result.passed is not None else None
    best_attempt = next((a for a in row.attempts if result and a.result == result), None)
    return head + [
        user.full_name or user.username,
        user.username,
        user.position_title or "",
        user.department_name or "",
        OUTCOME_LABELS[row.outcome.value],
        _points(final.score, final.total_points) if final else "",
        final.percent if final else "",
        len(row.attempts),
        _vn(result.submitted_at) if result else "",
        best_attempt.exam_code if best_attempt else "",
    ]


def _workbook(summary_columns: list[tuple[str, int]], summary_rows: list[list], detail_rows: list[list]) -> bytes:
    workbook = Workbook()
    _sheet(workbook, "Tổng hợp", summary_columns, summary_rows, first=True)
    _sheet(workbook, "Chi tiết", DETAIL_COLUMNS, detail_rows, first=False)
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


def build(summaries: list, details: dict[int, list]) -> bytes:
    """summaries: ExamResultSummaryOut theo thứ tự hiển thị; details: {survey_id: ExamResultRowOut | PracticeRowOut}."""
    summary_rows, detail_rows = [], []
    for item in summaries:
        survey = item.survey
        summary_rows.append([
            survey.code,
            survey.name,
            KIND_LABELS[survey.kind.value],
            ", ".join(c.name for c in survey.categories),
            ", ".join(item.positions),
            ", ".join(item.departments),
            _vn(survey.published_at)[:10],
            survey.pass_percent,
            item.total,
            item.passed,
            item.failed,
            item.pending,
            item.in_progress,
            item.total - item.passed - item.failed - item.pending - item.in_progress,
            round(item.passed / item.total * 100, 1) if item.total else 0,
        ])
        detail_rows += [_detail_row(survey, row) for row in details.get(survey.id, [])]
    return _workbook(SUMMARY_COLUMNS, summary_rows, detail_rows)


def build_people(people: list) -> bytes:
    """people: PersonResultOut theo thứ tự hiển thị. Tổng hợp mỗi người 1 dòng, Chi tiết mỗi kỳ của người đó 1 dòng."""
    summary_rows, detail_rows = [], []
    for person in people:
        counts = Counter(item.outcome.value for item in person.surveys)
        summary_rows.append([
            person.person_name,
            person.user.username if person.user else "(nhập tay)",
            person.position_title or "",
            person.department_name or "",
            len(person.surveys),
            *(counts[outcome] for outcome in OUTCOME_LABELS),
            round(counts["passed"] / len(person.surveys) * 100, 1),
        ])
        detail_rows += [_detail_row(item.survey, item.theory or item.practice) for item in person.surveys]
    return _workbook(PEOPLE_COLUMNS, summary_rows, detail_rows)
