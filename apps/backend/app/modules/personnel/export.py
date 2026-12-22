"""Xuất danh sách nhân sự ra Excel (.xlsx) - tạo trong bộ nhớ, không ghi file ra server."""

import io
from collections.abc import Callable, Sequence
from datetime import date

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.models.personnel import Employee, EmployeeStatus, Gender

STATUS_LABELS = {
    EmployeeStatus.ACTIVE: "Đang làm việc",
    EmployeeStatus.ON_LEAVE: "Đang nghỉ",
    EmployeeStatus.TERMINATED: "Đã nghỉ việc",
}
GENDER_LABELS = {Gender.MALE: "Nam", Gender.FEMALE: "Nữ", Gender.OTHER: "Khác"}
MARITAL_LABELS = {"single": "Độc thân", "married": "Đã kết hôn", "divorced": "Ly hôn", "widowed": "Góa"}

Column = tuple[str, Callable[[Employee], object], int]


def _date(value: date | None) -> str:
    return value.strftime("%d/%m/%Y") if value else ""


BASIC_COLUMNS: list[Column] = [
    ("Mã NV", lambda e: e.employee_code, 12),
    ("Họ và tên", lambda e: e.full_name, 26),
    ("Email công ty", lambda e: e.company_email, 30),
    ("Điện thoại", lambda e: e.phone, 14),
    ("Phòng ban", lambda e: e.department.name if e.department else "", 22),
    ("Chức vụ", lambda e: e.position.title if e.position else "", 20),
    ("Quản lý trực tiếp", lambda e: e.manager.full_name if e.manager else "", 24),
    ("Ngày vào làm", lambda e: _date(e.start_date), 13),
    ("Trạng thái", lambda e: STATUS_LABELS.get(e.status, ""), 15),
    ("Ngày nghỉ việc", lambda e: _date(e.termination_date), 14),
]

# Chỉ xuất khi người xuất có quyền xem chi tiết hồ sơ (cùng danh sách với SENSITIVE_FIELDS ở router)
SENSITIVE_COLUMNS: list[Column] = [
    ("Giới tính", lambda e: GENDER_LABELS.get(e.gender, "") if e.gender else "", 9),
    ("Ngày sinh", lambda e: _date(e.date_of_birth), 12),
    ("Số CCCD", lambda e: e.national_id, 16),
    ("Ngày cấp CCCD", lambda e: _date(e.id_issue_date), 13),
    ("Nơi cấp CCCD", lambda e: e.id_issue_place, 24),
    ("Email cá nhân", lambda e: e.personal_email, 28),
    ("Địa chỉ thường trú", lambda e: e.permanent_address, 34),
    ("Chỗ ở hiện tại", lambda e: e.address, 34),
    ("Mã số thuế", lambda e: e.tax_code, 14),
    ("Số sổ BHXH", lambda e: e.social_insurance_number, 14),
    ("Số tài khoản", lambda e: e.bank_account_number, 18),
    ("Ngân hàng", lambda e: e.bank_name, 24),
    ("Trình độ học vấn", lambda e: e.education_level, 16),
    ("Chuyên ngành", lambda e: e.major, 22),
    ("Tình trạng hôn nhân", lambda e: MARITAL_LABELS.get(e.marital_status or "", ""), 16),
    ("Số người phụ thuộc", lambda e: e.dependents_count, 12),
    ("Liên hệ khẩn cấp", lambda e: e.emergency_contact_name, 24),
    ("SĐT khẩn cấp", lambda e: e.emergency_contact_phone, 14),
    ("Lý do nghỉ việc", lambda e: e.termination_reason, 30),
]


def employees_to_xlsx(employees: Sequence[Employee], *, include_sensitive: bool) -> bytes:
    columns = BASIC_COLUMNS + (SENSITIVE_COLUMNS if include_sensitive else [])
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Nhân sự"

    sheet.append(["STT"] + [title for title, _, _ in columns])
    header_fill = PatternFill("solid", fgColor="21408F")  # navy thương hiệu (brand-700)
    for cell in sheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = header_fill
        cell.alignment = Alignment(vertical="center", wrap_text=True)

    for index, employee in enumerate(employees, start=1):
        # Ép kiểu chuỗi cho số CCCD, tài khoản... để Excel không đổi thành số khoa học / mất số 0 đầu
        sheet.append([index] + [_cell(getter(employee)) for _, getter, _ in columns])

    sheet.column_dimensions["A"].width = 6
    for i, (_, _, width) in enumerate(columns, start=2):
        sheet.column_dimensions[get_column_letter(i)].width = width
    sheet.freeze_panes = "C2"
    sheet.auto_filter.ref = sheet.dimensions

    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


def _cell(value: object) -> object:
    if value is None:
        return ""
    if isinstance(value, int):
        return value
    return str(value)
