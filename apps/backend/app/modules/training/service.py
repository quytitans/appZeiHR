"""Ngân hàng câu hỏi: chống trùng, danh mục và nhập từ file Excel."""

import hashlib
import io
import re
import unicodedata

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.common.excel import bad_file, open_workbook, text_key
from app.models.training import (
    DEFAULT_QUESTION_CATEGORY,
    Question,
    QuestionCategory,
    QuestionDifficulty,
    QuestionOption,
    QuestionType,
)
from app.modules.training.schemas import (
    MAX_CATEGORY,
    MAX_CONTENT,
    MAX_OPTION,
    MAX_SAMPLE_ANSWER,
    QuestionImportPreview,
    QuestionImportRow,
    QuestionOptionIn,
)

MAX_ROWS = 2000
HEADER_SEARCH_ROWS = 10
MAX_COLUMNS = 50

DIFFICULTY_LABELS = {
    QuestionDifficulty.EASY: "Dễ",
    QuestionDifficulty.MEDIUM: "Trung bình",
    QuestionDifficulty.HARD: "Khó",
}
DIFFICULTIES = {text_key(label): value for value, label in DIFFICULTY_LABELS.items()}
TYPE_LABELS = {
    QuestionType.SINGLE: "1 đáp án",
    QuestionType.MULTIPLE: "Nhiều đáp án",
    QuestionType.TRUE_FALSE: "Đúng / Sai",
    QuestionType.ESSAY: "Tự luận",
}
TYPES = {text_key(label): value for value, label in TYPE_LABELS.items()} | {
    "trac nghiem 1 dap an dung": QuestionType.SINGLE,
    "trac nghiem nhieu dap an dung": QuestionType.MULTIPLE,
    "cau hoi tu luan": QuestionType.ESSAY,
}
OPTION_LETTERS = "ABCDEF"
MAX_OPTIONS = len(OPTION_LETTERS)
# Khớp OPTION_RULES ở apps/frontend/src/types/training.ts - sửa thì sửa cả 2
MIN_OPTIONS = {QuestionType.SINGLE: 2, QuestionType.MULTIPLE: 3}
TRUE_FALSE_LABELS = ("Đúng", "Sai")
# Cách ghi đáp án câu Đúng / Sai trong file (ô kiểu logic của Excel đọc ra là True / False)
TRUE_FALSE_ANSWERS = {"dung": True, "true": True, "sai": False, "false": False}
# Trường -> các tên cột chấp nhận, tên đầu là tên chuẩn trong file mẫu
COLUMNS = {
    "content": ("Nội dung", "Nội dung câu hỏi", "Câu hỏi"),
    "type": ("Loại", "Loại câu hỏi"),
    "category": ("Danh mục",),
    "difficulty": ("Độ khó", "Mức độ"),
    **{f"option_{x}": (f"Phương án {x}", f"Đáp án {x}", x) for x in OPTION_LETTERS},
    "answer": ("Đáp án đúng", "Đáp án"),
}
# File chỉ có câu Đúng / Sai, Tự luận thì không cần cột phương án
OPTIONAL_COLUMNS = {f"option_{x}" for x in OPTION_LETTERS}


def true_false_options(answer: bool) -> list[QuestionOptionIn]:
    """Phương án của câu Đúng / Sai luôn do hệ thống sinh."""
    return [
        QuestionOptionIn(content=label, is_correct=value is answer) for label, value in zip(TRUE_FALSE_LABELS, (True, False))
    ]


def check_options(question_type: QuestionType, options: list[QuestionOptionIn]) -> str | None:
    """Câu báo lỗi nếu phương án chưa đủ để đưa vào đề và chấm được; None = hợp lệ."""
    if question_type is QuestionType.ESSAY:
        return "Câu Tự luận không có phương án trả lời" if options else None
    if question_type is QuestionType.TRUE_FALSE:
        if [o.content for o in options] != list(TRUE_FALSE_LABELS) or sum(o.is_correct for o in options) != 1:
            return "Câu Đúng / Sai phải chọn đáp án là Đúng hoặc Sai"
        return None
    if any(not o.content for o in options):
        return "Phương án không được để trống"
    minimum = MIN_OPTIONS[question_type]
    if not minimum <= len(options) <= MAX_OPTIONS:
        return f"Cần từ {minimum} đến {MAX_OPTIONS} phương án"
    if len({content_hash(o.content) for o in options}) != len(options):
        return "Các phương án không được trùng nhau"
    correct = sum(o.is_correct for o in options)
    if question_type is QuestionType.SINGLE:
        return None if correct == 1 else "Phải đánh dấu đúng 1 đáp án đúng"
    if correct < 2:
        return "Phải đánh dấu ít nhất 2 đáp án đúng"
    return None if correct < len(options) else "Phải có ít nhất 1 phương án sai"


def option_rows(options: list[QuestionOptionIn]) -> list[QuestionOption]:
    return [
        QuestionOption(position=position, content=o.content, is_correct=o.is_correct)
        for position, o in enumerate(options, start=1)
    ]


def content_hash(content: str) -> str:
    """Trùng = giống hệt sau khi bỏ khác biệt hoa/thường, khoảng trắng và cách gõ dấu."""
    text = " ".join(unicodedata.normalize("NFC", content).casefold().split())
    return hashlib.sha256(text.encode()).hexdigest()


def default_category(db: Session) -> QuestionCategory:
    category = db.query(QuestionCategory).filter(QuestionCategory.is_default.is_(True)).first()
    if category is None:
        category = QuestionCategory(name=DEFAULT_QUESTION_CATEGORY, is_default=True)
        db.add(category)
        db.flush()
    return category


def _text(value: object) -> str:
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return "" if value is None else str(value).strip()


def _read_options(question_type: QuestionType, texts: dict[str, str], answer: str) -> tuple[list[QuestionOptionIn], str | None]:
    """(phương án, câu báo lỗi) của 1 dòng. Ô phương án trống thì bỏ qua."""
    if question_type is QuestionType.ESSAY:
        # Có phương án = nhiều khả năng chọn nhầm loại: báo lỗi, không âm thầm bỏ phương án
        if filled := [x for x, text in texts.items() if text]:
            return [], f"Câu Tự luận phải để trống các phương án (đang có {', '.join(filled)}), hoặc đổi lại cột Loại"
        if len(answer) > MAX_SAMPLE_ANSWER:
            return [], f"Gợi ý đáp án dài quá {MAX_SAMPLE_ANSWER} ký tự"
        return [], None
    if question_type is QuestionType.TRUE_FALSE:
        value = TRUE_FALSE_ANSWERS.get(text_key(answer))
        if value is None:
            return [], "Đáp án đúng của câu Đúng / Sai phải ghi Đúng hoặc Sai"
        return true_false_options(value), None
    if too_long := [x for x, text in texts.items() if len(text) > MAX_OPTION]:
        return [], f"Phương án {', '.join(too_long)} dài quá {MAX_OPTION} ký tự"
    letters = set(re.findall(r"[A-Z]", answer.upper()))
    options = [QuestionOptionIn(content=text, is_correct=x in letters) for x, text in texts.items() if text]
    if not letters or re.sub(r"[A-Za-z,;.\s]+", "", answer) or len(letters) != len(re.findall(r"[A-Za-z]", answer)):
        return options, "Đáp án đúng phải ghi bằng chữ cái của phương án, vd B hoặc A,C"
    if unknown := sorted(x for x in letters if not texts.get(x)):
        return options, f"Đáp án đúng ghi {', '.join(unknown)} nhưng phương án đó đang trống"
    return options, check_options(question_type, options)


def _find_header(rows: list[tuple]) -> tuple[int, dict[str, int]]:
    """(dòng tiêu đề, {trường: vị trí cột}). Thiếu cột nào thì báo đúng tên cột đó."""
    names = {text_key(name): field for field, aliases in COLUMNS.items() for name in aliases}
    best: tuple[int, dict[str, int]] = (0, {})
    for index, row in enumerate(rows[:HEADER_SEARCH_ROWS]):
        found: dict[str, int] = {}
        for column, cell in enumerate(row):
            if field := names.get(text_key(cell)):
                found.setdefault(field, column)
        if len(found) > len(best[1]):
            best = (index, found)
    if missing := [a[0] for field, a in COLUMNS.items() if field not in best[1] and field not in OPTIONAL_COLUMNS]:
        raise bad_file(f"File thiếu cột: {', '.join(missing)}. Hãy dùng file mẫu.")
    return best


def _question_sheet(workbook):
    """Trang chứa câu hỏi: trang tên "Câu hỏi"; file tự làm thì lấy trang đầu tiên không phải trang phụ của file mẫu."""
    if not workbook.worksheets:
        raise bad_file("File không có trang tính nào")
    by_name = {text_key(ws.title): ws for ws in workbook.worksheets}
    if sheet := by_name.get(text_key(QUESTION_SHEET)):
        return sheet
    helpers = {text_key(name) for name in HELPER_SHEETS}
    return next((ws for ws in workbook.worksheets if text_key(ws.title) not in helpers), workbook.worksheets[0])


def read_questions(db: Session, content: bytes) -> QuestionImportPreview:
    """Đọc trang "Câu hỏi" và đánh giá từng dòng. Không ghi DB."""
    workbook = open_workbook(content)
    try:
        sheet = _question_sheet(workbook)
        cells = list(
            sheet.iter_rows(
                max_row=min(sheet.max_row, MAX_ROWS + HEADER_SEARCH_ROWS + 1),
                max_col=min(sheet.max_column, MAX_COLUMNS),
                values_only=True,
            )
        )
    finally:
        workbook.close()
    header, columns = _find_header(cells)

    categories = {text_key(c.name): c.name for c in db.query(QuestionCategory)}
    existing = set(db.scalars(select(Question.content_hash)))
    in_file: dict[str, int] = {}
    new_categories: dict[str, str] = {}
    rows: list[QuestionImportRow] = []
    for index, cell in enumerate(cells[header + 1 :], start=header + 2):
        values = {field: _text(cell[column]) for field, column in columns.items()}
        if not any(values.values()):
            continue
        text, category, level = values["content"], values["category"], values["difficulty"]
        question_type = TYPES.get(text_key(values["type"]))
        key = text_key(category)
        difficulty = DIFFICULTIES.get(text_key(level))
        errors = []
        if not text:
            errors.append("Thiếu nội dung")
        elif len(text) > MAX_CONTENT:
            errors.append(f"Nội dung dài quá {MAX_CONTENT} ký tự")
        if not key:
            errors.append("Thiếu danh mục")
        elif len(category) > MAX_CATEGORY:
            errors.append(f"Tên danh mục dài quá {MAX_CATEGORY} ký tự")
        if not level:
            errors.append("Thiếu độ khó")
        elif difficulty is None:
            errors.append(f"Độ khó “{level[:50]}” không hợp lệ, chỉ nhận Dễ, Trung bình, Khó")

        options: list[QuestionOptionIn] = []
        if not values["type"]:
            errors.append("Thiếu loại câu hỏi")
        elif question_type is None:
            errors.append(f"Loại “{values['type'][:50]}” không hợp lệ, chỉ nhận {', '.join(TYPE_LABELS.values())}")
        else:
            texts = {x: values.get(f"option_{x}", "") for x in OPTION_LETTERS}
            options, option_error = _read_options(question_type, texts, values["answer"])
            if option_error:
                errors.append(option_error)

        row = QuestionImportRow(
            row_number=index, content=text[:MAX_CONTENT], category=category[:MAX_CATEGORY], difficulty=difficulty,
            type=question_type, options=options, status="new",
            sample_answer=(values["answer"][:MAX_SAMPLE_ANSWER] or None) if question_type is QuestionType.ESSAY else None,
        )
        rows.append(row)
        if errors:
            row.status, row.message = "error", "; ".join(errors)
            continue
        digest = content_hash(text)
        if digest in existing:
            row.status, row.message = "exists", "Đã có trong ngân hàng"
            continue
        if digest in in_file:
            row.status, row.message = "exists", f"Trùng với dòng {in_file[digest]}"
            continue
        in_file[digest] = index
        if key in categories:
            row.category = categories[key]
        else:
            row.category = new_categories.setdefault(key, category)
            row.is_new_category = True
    if not rows:
        raise bad_file("File không có câu hỏi nào")
    if len(rows) > MAX_ROWS:
        raise bad_file(f"File có quá {MAX_ROWS} dòng, vui lòng tách nhỏ")
    return QuestionImportPreview(rows=rows, new_categories=list(new_categories.values()))


def add_questions(db: Session, rows: list[QuestionImportRow], user_id: int | None) -> int:
    """Thêm mọi dòng "new" (tạo danh mục còn thiếu). Không commit."""
    categories = {text_key(c.name): c for c in db.query(QuestionCategory)}
    # Cùng thời điểm tạo -> danh sách (mới nhất trước) giữ đúng thứ tự các dòng trong file
    now = db.scalar(select(func.now()))
    created = 0
    for row in rows:
        if row.status != "new":
            continue
        category = categories.get(text_key(row.category))
        if category is None:
            category = categories[text_key(row.category)] = QuestionCategory(name=row.category)
            db.add(category)
            db.flush()
        db.add(
            Question(
                content=row.content,
                content_hash=content_hash(row.content),
                category_id=category.id,
                difficulty=row.difficulty,
                type=row.type,
                options=option_rows(row.options),
                sample_answer=row.sample_answer,
                created_by_id=user_id,
                created_at=now,
            )
        )
        created += 1
    db.flush()
    return created


QUESTION_SHEET = "Câu hỏi"
GUIDE_SHEET = "Hướng dẫn"
EXAMPLE_SHEET = "Ví dụ"
CATEGORY_SHEET = "Danh mục"
HELPER_SHEETS = (GUIDE_SHEET, EXAMPLE_SHEET, CATEGORY_SHEET)

TEMPLATE_EXAMPLES = (
    (1, "Số điện thoại gọi cứu hỏa là số nào?", "1 đáp án", "An toàn", "Dễ", "113", "114", "115", None, None, None, "B"),
    (2, "Bình chữa cháy CO2 không dùng cho đám cháy nào?", "1 đáp án", "An toàn", "Trung bình",
     "Giấy, gỗ", "Thiết bị điện", "Kim loại kiềm (natri, kali)", "Xăng dầu", None, None, "C"),
    (3, "Những việc nào cần làm khi phát hiện cháy?", "Nhiều đáp án", "An toàn", "Trung bình",
     "Hô hoán báo mọi người", "Gọi 114", "Dùng thang máy thoát nạn", "Ngắt điện khu vực cháy", None, None, "A,B,D"),
    (4, "Được dùng thang máy khi có cháy.", "Đúng / Sai", "An toàn", "Dễ", *([None] * MAX_OPTIONS), "Sai"),
    (5, "Phải kiểm tra áp suất bình chữa cháy định kỳ.", "Đúng / Sai", "An toàn", "Dễ", *([None] * MAX_OPTIONS), "Đúng"),
    (6, "Trình bày các bước bạn sẽ làm khi phát hiện cháy tại nơi làm việc.", "Tự luận", "An toàn", "Trung bình",
     *([None] * MAX_OPTIONS), "Cần nêu đủ: hô hoán báo động, ngắt điện, gọi 114, dùng bình chữa cháy, thoát nạn bằng thang bộ."),
    (7, "Theo bạn, cần làm gì để phòng cháy nổ tại cơ sở?", "Tự luận", "An toàn", "Khó", *([None] * MAX_OPTIONS), None),
)

_HEAD_FILL = PatternFill("solid", fgColor="21408F")
_SECTION_FILL = PatternFill("solid", fgColor="F3F7FF")


def _guide_sheet(workbook: Workbook, categories: list[str]) -> None:
    """Trang Hướng dẫn: viết để người và AI đọc là điền đúng. Quy tắc lấy từ chính các hằng số dùng khi đọc file."""
    sheet = workbook.create_sheet(GUIDE_SHEET, 0)
    sheet.column_dimensions["A"].width = 24
    sheet.column_dimensions["B"].width = 14
    sheet.column_dimensions["C"].width = 46
    sheet.column_dimensions["D"].width = 70
    wrap = Alignment(wrap_text=True, vertical="top")

    def title(text: str) -> None:
        sheet.append([])
        sheet.append([text])
        row = sheet.max_row
        sheet.merge_cells(start_row=row, start_column=1, end_row=row, end_column=4)
        cell = sheet.cell(row, 1)
        cell.font = Font(bold=True, size=12, color="21408F")
        cell.fill = _SECTION_FILL

    def header(*cells: str) -> None:
        sheet.append(list(cells))
        for cell in sheet[sheet.max_row]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = _HEAD_FILL
            cell.alignment = Alignment(vertical="center", wrap_text=True)

    def row(*cells: str) -> None:
        sheet.append(list(cells))
        for cell in sheet[sheet.max_row]:
            cell.alignment = wrap

    def line(text: str) -> None:
        sheet.append([text])
        r = sheet.max_row
        sheet.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
        sheet.cell(r, 1).alignment = wrap
        sheet.row_dimensions[r].height = 15 * max(1, len(text) // 150 + 1)

    sheet.append(["HƯỚNG DẪN ĐIỀN FILE NHẬP CÂU HỎI (Ngân hàng câu hỏi - HKMedi One)"])
    sheet.merge_cells("A1:D1")
    sheet["A1"].font = Font(bold=True, size=14, color="21408F")

    title("1. Cấu trúc file")
    header("Trang tính", "", "Dùng để", "Ghi chú")
    row(GUIDE_SHEET, "", "Đọc trước khi điền", "Trang này. Hệ thống không đọc trang này.")
    row(QUESTION_SHEET, "", "ĐIỀN CÂU HỎI VÀO ĐÂY", "Mỗi dòng 1 câu hỏi, bắt đầu từ dòng 2. Giữ nguyên dòng tiêu đề (dòng 1), "
        "không đổi tên trang. Cột Loại, Độ khó, Danh mục có danh sách chọn sẵn.")
    row(EXAMPLE_SHEET, "", "Xem mẫu từng loại câu hỏi", "Hệ thống không đọc trang này, chép sang trang Câu hỏi nếu muốn dùng.")
    row(CATEGORY_SHEET, "", "Danh mục đang có trong hệ thống", f"Hiện có {len(categories)} danh mục. "
        "Gõ tên danh mục mới ở trang Câu hỏi thì hệ thống tự tạo khi nhập.")

    title("2. Các cột của trang Câu hỏi")
    header("Cột", "Bắt buộc", "Giá trị hợp lệ", "Ghi chú")
    row("STT", "Không", "Số bất kỳ", "Chỉ để dễ theo dõi, hệ thống bỏ qua.")
    row("Nội dung", "Có", f"Chữ, tối đa {MAX_CONTENT} ký tự", "Câu hỏi. Không được trùng câu đã có trong ngân hàng hoặc "
        "trùng dòng khác trong file (không phân biệt hoa/thường, khoảng trắng thừa).")
    row("Loại", "Có", " | ".join(TYPE_LABELS.values()), "Ghi đúng 1 trong các giá trị bên trái (chọn từ danh sách).")
    row("Danh mục", "Có", f"Tên danh mục, tối đa {MAX_CATEGORY} ký tự", "Tên đã có (xem trang Danh mục) hoặc tên mới.")
    row("Độ khó", "Có", " | ".join(DIFFICULTY_LABELS.values()), "Dùng để chia số câu trắc nghiệm theo độ khó khi tạo đề. "
        "Câu Tự luận vẫn phải ghi độ khó để phân loại, nhưng khi tạo đề được chọn ngẫu nhiên, không xét độ khó.")
    row(f"Phương án {OPTION_LETTERS[0]} … Phương án {OPTION_LETTERS[-1]}", "Tùy loại",
        f"Chữ, mỗi ô tối đa {MAX_OPTION} ký tự", f"Tối đa {MAX_OPTIONS} phương án. Điền liên tục từ A, ô trống bị bỏ qua. "
        "Câu Đúng / Sai và câu Tự luận để trống hết.")
    row("Đáp án đúng", "Có (trừ Tự luận)", "Chữ cái của phương án, hoặc Đúng / Sai; câu Tự luận: gợi ý đáp án",
        "Xem quy tắc từng loại ở mục 3.")

    title("3. Quy tắc từng loại câu hỏi")
    header("Loại", "Số phương án", "Cách ghi Đáp án đúng", "Ví dụ")
    row(TYPE_LABELS[QuestionType.SINGLE], f"{MIN_OPTIONS[QuestionType.SINGLE]} - {MAX_OPTIONS}",
        "Đúng 1 chữ cái, vd: B", "Phương án A=113, B=114, C=115 → Đáp án đúng: B")
    row(TYPE_LABELS[QuestionType.MULTIPLE], f"{MIN_OPTIONS[QuestionType.MULTIPLE]} - {MAX_OPTIONS}",
        "Từ 2 chữ cái trở lên, cách nhau dấu phẩy, vd: A,C. Phải còn ít nhất 1 phương án sai.",
        "4 phương án, đúng A, B, D → Đáp án đúng: A,B,D")
    row(TYPE_LABELS[QuestionType.TRUE_FALSE], "Không điền", "Ghi Đúng hoặc Sai",
        "“Được dùng thang máy khi có cháy.” → Đáp án đúng: Sai")
    row(TYPE_LABELS[QuestionType.ESSAY], "Không điền",
        f"Không bắt buộc. Ghi gợi ý đáp án / ý cần có cho người chấm, tối đa {MAX_SAMPLE_ANSWER} ký tự.",
        "“Trình bày các bước khi phát hiện cháy.” → Đáp án đúng: Cần nêu đủ: báo động, ngắt điện, gọi 114…")
    line("Câu Tự luận: người thi tự gõ câu trả lời; người quản lý chấm từng câu Đạt / Không đạt ở trang Kết quả đánh giá "
         "(Đạt = đủ điểm của câu). Kỳ có câu tự luận chỉ có kết quả cuối cùng sau khi chấm xong. Người thi không thấy gợi "
         "ý đáp án khi đang làm bài, chỉ thấy khi xem lại bài đã chấm.")
    line("Khi làm bài, câu Nhiều đáp án phải chọn đủ và đúng hết mới được điểm. Thứ tự phương án được xáo cho từng "
         "người thi, nên đừng viết phương án kiểu “Cả A và B đều đúng” hay “Tất cả các ý trên”.")

    title("4. Các bước nhập")
    for step in (
        "Bước 1: Điền câu hỏi vào trang Câu hỏi, mỗi dòng 1 câu (có thể chép từ trang Ví dụ).",
        "Bước 2: Lưu file dạng .xlsx (tối đa 5MB, tối đa {} dòng).".format(MAX_ROWS),
        "Bước 3: Ở Ngân hàng câu hỏi, bấm Nhập từ file và chọn file. Hệ thống hiện xem trước từng dòng: "
        "Mới / Đã có / Lỗi (kèm lý do).",
        "Bước 4: Bấm Nhập. Chỉ các dòng Mới được thêm; dòng Lỗi sửa trong file rồi nhập lại, dòng Đã có bị bỏ qua.",
    ):
        line(step)

    title("5. Lỗi hay gặp")
    header("Lỗi", "", "Nguyên nhân", "Cách sửa")
    row("Thiếu cột", "", "Đổi tên / xóa cột tiêu đề", "Dùng lại file mẫu, giữ nguyên dòng tiêu đề.")
    row("Đáp án đúng không hợp lệ", "", "Ghi nội dung thay vì chữ cái, hoặc chữ cái của ô trống",
        "Ghi chữ cái (B, A,C); kiểm tra phương án đó đã có nội dung.")
    row("Câu Tự luận phải để trống các phương án", "", "Chọn loại Tự luận nhưng vẫn điền Phương án A, B...",
        "Xóa các phương án, hoặc đổi Loại thành 1 đáp án / Nhiều đáp án.")
    row("Loại / Độ khó không hợp lệ", "", "Gõ sai chính tả", "Chọn từ danh sách trong ô.")
    row("Phương án trùng nhau", "", "2 phương án giống hệt", "Sửa cho các phương án khác nhau.")
    row("Đã có trong ngân hàng", "", "Câu này đã được nhập trước đó", "Không cần làm gì, dòng bị bỏ qua.")

    title("6. Dành cho AI soạn câu hỏi (tóm tắt máy đọc)")
    line("Xuất 1 bảng đúng các cột theo thứ tự: STT | Nội dung | Loại | Danh mục | Độ khó | Phương án A | Phương án B | "
         "Phương án C | Phương án D | Phương án E | Phương án F | Đáp án đúng. "
         f"Loại ∈ {{{', '.join(TYPE_LABELS.values())}}}. Độ khó ∈ {{{', '.join(DIFFICULTY_LABELS.values())}}}. "
         f"1 đáp án: {MIN_OPTIONS[QuestionType.SINGLE]}-{MAX_OPTIONS} phương án, Đáp án đúng = 1 chữ cái. "
         f"Nhiều đáp án: {MIN_OPTIONS[QuestionType.MULTIPLE]}-{MAX_OPTIONS} phương án, Đáp án đúng = ≥2 chữ cái cách "
         "nhau dấu phẩy, không được đúng hết. Đúng / Sai: để trống phương án, Đáp án đúng = Đúng hoặc Sai. "
         "Tự luận: để trống phương án, Đáp án đúng = các ý cần có để người chấm đối chiếu (nên có, không bắt buộc), "
         "câu hỏi phải trả lời được bằng vài câu văn và chấm được Đạt / Không đạt. "
         "Các phương án trong 1 câu không trùng nhau, không phụ thuộc thứ tự (không dùng “tất cả các ý trên”). "
         "Mỗi câu chỉ có 1 cách hiểu, đáp án dựa trên quy định chuyên môn hiện hành.")
    sheet.freeze_panes = "A2"


def import_template(db: Session) -> bytes:
    """File mẫu: trang "Hướng dẫn" (đọc trước), trang "Câu hỏi" để điền (có danh sách chọn), trang "Ví dụ" cho từng loại, trang "Danh mục" liệt kê danh mục hiện có."""
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = QUESTION_SHEET
    examples = workbook.create_sheet(EXAMPLE_SHEET)
    for target in (sheet, examples):
        target.append(["STT", *(aliases[0] for aliases in COLUMNS.values())])
        for cell in target[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="21408F")
            cell.alignment = Alignment(horizontal="center", vertical="center")
        for index, width in enumerate((6, 70, 16, 30, 14, *([26] * MAX_OPTIONS), 14)):
            target.column_dimensions[chr(ord("A") + index)].width = width
        target.freeze_panes = "A2"
    for example in TEMPLATE_EXAMPLES:
        examples.append(example)

    names = [c.name for c in db.query(QuestionCategory).order_by(QuestionCategory.is_default, QuestionCategory.name)]
    listing = workbook.create_sheet(CATEGORY_SHEET)
    listing.append(["Danh mục hiện có (gõ tên mới ở trang Câu hỏi thì hệ thống tự tạo thêm)"])
    listing["A1"].font = Font(bold=True)
    listing.column_dimensions["A"].width = 70
    for index, name in enumerate(names, start=2):
        cell = listing.cell(index, 1, name)
        cell.data_type = "s"  # tên bắt đầu bằng "=" vẫn là chữ, không thành công thức

    last = MAX_ROWS + 1
    if names:
        pick_category = DataValidation(
            type="list", formula1=f"'Danh mục'!$A$2:$A${len(names) + 1}", allow_blank=True, showErrorMessage=False
        )
        pick_category.add(f"D2:D{last}")
        sheet.add_data_validation(pick_category)
    pick_level = DataValidation(
        type="list", formula1=f'"{",".join(DIFFICULTY_LABELS.values())}"', allow_blank=True, showErrorMessage=True,
        errorTitle="Độ khó", error="Chỉ chọn Dễ, Trung bình hoặc Khó",
    )
    pick_level.add(f"E2:E{last}")
    sheet.add_data_validation(pick_level)
    pick_type = DataValidation(
        type="list", formula1=f'"{",".join(TYPE_LABELS.values())}"', allow_blank=True, showErrorMessage=True,
        errorTitle="Loại", error="Chỉ chọn " + ", ".join(TYPE_LABELS.values()),
    )
    pick_type.add(f"C2:C{last}")
    sheet.add_data_validation(pick_type)

    _guide_sheet(workbook, names)
    workbook.active = 0  # mở file là thấy Hướng dẫn trước

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
