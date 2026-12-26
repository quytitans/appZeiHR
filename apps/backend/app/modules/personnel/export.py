"""Xuất danh sách nhân sự ra Excel (.xlsx) - tạo trong bộ nhớ, không ghi file ra server."""

import io
from collections.abc import Callable, Sequence
from datetime import date

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.models.personnel import Employee, EmployeeStatus, Gender, PositionLevel

STATUS_LABELS = {
    EmployeeStatus.ACTIVE: "Đang làm việc",
    EmployeeStatus.PROBATION: "Đang thử việc",
    EmployeeStatus.TERMINATED: "Đã nghỉ việc",
}
GENDER_LABELS = {Gender.MALE: "Nam", Gender.FEMALE: "Nữ", Gender.OTHER: "Khác"}

# Khớp POSITION_LEVEL_LABELS ở frontend (src/types/personnel.ts)
LEVEL_LABELS = {
    PositionLevel.STAFF: "Nhân viên",
    PositionLevel.TEAM_LEAD: "Trưởng nhóm",
    PositionLevel.DEPARTMENT_HEAD: "Trưởng phòng",
    PositionLevel.DIRECTOR: "Giám đốc",
    PositionLevel.CEO: "CEO",
}
PROBATION_LABELS = {"in_progress": "Đang thử việc", "passed": "Đạt", "failed": "Không đạt"}
SIGNED_LABELS = {"signed": "Đã ký", "unsigned": "Chưa ký"}
SOCIAL_INSURANCE_LABELS = {"active": "Đang đóng", "inactive": "Chưa đóng"}
RECORD_LABELS = {"complete": "Đủ", "missing": "Thiếu"}

# (tiêu đề, cách lấy giá trị, độ rộng, nhạy cảm). Cột nhạy cảm chỉ xuất khi người xuất có quyền xem
# chi tiết hồ sơ - cùng danh sách với SENSITIVE_FIELDS ở router + INTERNAL_FIELDS ở service.
Column = tuple[str, Callable[[Employee], object], int, bool]


def _date(value: date | None) -> str:
    return value.strftime("%d/%m/%Y") if value else ""


def _extra_records(e: Employee) -> str:
    """Giấy tờ tự thêm khác nhau giữa các nhân viên -> gộp 1 cột: "Bằng lái xe: Đủ; Lý lịch tư pháp: Thiếu"."""
    return "; ".join(
        f"{r['name']}: {RECORD_LABELS[r['status']]}" if r.get("status") else r["name"] for r in e.hs_extra or []
    )


# Tên và thứ tự cột theo file danh sách nhân sự của công ty
COLUMNS: list[Column] = [
    ("Phòng ban / Team", lambda e: e.department.name if e.department else "", 22, False),
    ("Mã NV", lambda e: e.employee_code, 12, False),
    ("Họ và tên", lambda e: e.full_name, 26, False),
    ("Giới tính", lambda e: GENDER_LABELS.get(e.gender, "") if e.gender else "", 9, True),
    ("Chức danh", lambda e: e.position.title if e.position else "", 20, False),
    ("Zei Level", lambda e: LEVEL_LABELS[e.position.level] if e.position else "", 14, False),
    ("Ngày sinh", lambda e: _date(e.date_of_birth), 12, True),
    ("Số điện thoại", lambda e: e.phone, 14, False),
    ("Chuyên môn nghiệp vụ", lambda e: e.major, 22, True),
    ("CCCD", lambda e: e.national_id, 16, True),
    ("Ngày cấp CCCD", lambda e: _date(e.id_issue_date), 13, True),
    ("Nơi cấp CCCD", lambda e: e.id_issue_place, 24, True),
    ("Quê quán/Địa chỉ", lambda e: e.permanent_address, 34, True),
    ("Ngày nhận việc", lambda e: _date(e.start_date), 13, False),
    ("Số ngày thử việc", lambda e: e.probation_days, 10, True),
    ("Ngày hết thử việc", lambda e: _date(e.probation_end_date), 13, True),
    ("Trạng thái thử việc", lambda e: PROBATION_LABELS.get(e.probation_status or "", ""), 14, True),
    ("Đã ký HĐ thử việc?", lambda e: SIGNED_LABELS.get(e.probation_contract_status or "", ""), 12, True),
    ("Ngày ký HĐLĐ", lambda e: _date(e.contract_signed_date), 13, True),
    ("Số HĐLĐ", lambda e: e.contract_number, 18, True),
    ("Ngày tái ký HĐLĐ", lambda e: _date(e.contract_renewal_date), 13, True),
    ("Ngày được tăng lương gần nhất", lambda e: _date(e.last_salary_raise_date), 16, True),
    ("Mức lương hiện tại", lambda e: e.current_salary, 16, True),
    ("Trạng thái BHXH", lambda e: SOCIAL_INSURANCE_LABELS.get(e.social_insurance_status or "", ""), 13, True),
    ("Ngày bắt đầu đóng BHXH", lambda e: _date(e.social_insurance_start_date), 14, True),
    ("Ngày nghỉ việc", lambda e: _date(e.termination_date), 14, False),
    ("Lý do nghỉ việc", lambda e: e.termination_reason, 30, True),
    ("Trạng thái NS", lambda e: STATUS_LABELS.get(e.work_status, ""), 15, False),
    ("Ghi chú", lambda e: e.notes, 30, True),
    ("Số tài khoản ngân hàng", lambda e: e.bank_account_number, 18, True),
    ("Ngân hàng", lambda e: e.bank_name, 24, True),
    ("Link Facebook", lambda e: e.facebook_url, 30, True),
    ("HS - CCCD", lambda e: RECORD_LABELS.get(e.hs_national_id or "", ""), 10, True),
    ("HS - Sơ yếu lý lịch", lambda e: RECORD_LABELS.get(e.hs_resume or "", ""), 12, True),
    ("HS - Giấy khám sức khỏe", lambda e: RECORD_LABELS.get(e.hs_health_certificate or "", ""), 14, True),
    ("HS - Bằng cấp/chứng chỉ", lambda e: RECORD_LABELS.get(e.hs_degree or "", ""), 14, True),
    ("HS - Giấy khai sinh", lambda e: RECORD_LABELS.get(e.hs_birth_certificate or "", ""), 12, True),
    ("HS - Xác nhận cư trú", lambda e: RECORD_LABELS.get(e.hs_residence or "", ""), 12, True),
    ("HS - Đơn xin việc", lambda e: RECORD_LABELS.get(e.hs_job_application or "", ""), 12, True),
    ("HS - Giấy tờ khác", _extra_records, 34, True),
    ("Link hồ sơ", lambda e: e.records_url, 30, True),
    ("Note", lambda e: e.records_note, 30, True),
    # Không có trong file gốc, user yêu cầu giữ
    ("Email", lambda e: e.email, 30, True),
]


def employees_to_xlsx(employees: Sequence[Employee], *, include_sensitive: bool) -> bytes:
    columns = [c for c in COLUMNS if include_sensitive or not c[3]]
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Nhân sự"

    sheet.append(["STT"] + [title for title, *_ in columns])
    header_fill = PatternFill("solid", fgColor="21408F")  # navy thương hiệu (brand-700)
    for cell in sheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = header_fill
        cell.alignment = Alignment(vertical="center", wrap_text=True)

    for index, employee in enumerate(employees, start=1):
        # Ép kiểu chuỗi cho số CCCD, tài khoản... để Excel không đổi thành số khoa học / mất số 0 đầu
        sheet.append([index] + [_cell(getter(employee)) for _, getter, *_ in columns])

    sheet.column_dimensions["A"].width = 6
    for i, (_, _, width, _) in enumerate(columns, start=2):
        sheet.column_dimensions[get_column_letter(i)].width = width
    sheet.freeze_panes = "E2"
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
