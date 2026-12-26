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
}
TYPES = {text_key(label): value for value, label in TYPE_LABELS.items()} | {
    "trac nghiem 1 dap an dung": QuestionType.SINGLE,
    "trac nghiem nhieu dap an dung": QuestionType.MULTIPLE,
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
# File chỉ có câu Đúng / Sai thì không cần cột phương án
OPTIONAL_COLUMNS = {f"option_{x}" for x in OPTION_LETTERS}


def true_false_options(answer: bool) -> list[QuestionOptionIn]:
    """Phương án của câu Đúng / Sai luôn do hệ thống sinh."""
    return [
        QuestionOptionIn(content=label, is_correct=value is answer) for label, value in zip(TRUE_FALSE_LABELS, (True, False))
    ]


def check_options(question_type: QuestionType, options: list[QuestionOptionIn]) -> str | None:
    """Câu báo lỗi nếu phương án chưa đủ để đưa vào đề và chấm được; None = hợp lệ."""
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


def read_questions(db: Session, content: bytes) -> QuestionImportPreview:
    """Đọc trang tính đầu tiên và đánh giá từng dòng. Không ghi DB."""
    workbook = open_workbook(content)
    try:
        if not workbook.worksheets:
            raise bad_file("File không có trang tính nào")
        sheet = workbook.worksheets[0]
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
                created_by_id=user_id,
                created_at=now,
            )
        )
        created += 1
    db.flush()
    return created


TEMPLATE_EXAMPLES = (
    (1, "Số điện thoại gọi cứu hỏa là số nào?", "1 đáp án", "An toàn", "Dễ", "113", "114", "115", None, None, None, "B"),
    (2, "Những số nào là số chẵn?", "Nhiều đáp án", "Khác", "Dễ", "2", "3", "4", "5", None, None, "A,C"),
    (3, "Được dùng thang máy khi có cháy.", "Đúng / Sai", "An toàn", "Dễ", *([None] * MAX_OPTIONS), "Sai"),
)


def import_template(db: Session) -> bytes:
    """File mẫu: trang "Câu hỏi" để điền (có danh sách chọn), trang "Ví dụ" cho từng loại, trang "Danh mục" liệt kê danh mục hiện có."""
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Câu hỏi"
    examples = workbook.create_sheet("Ví dụ")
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
    listing = workbook.create_sheet("Danh mục")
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

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
