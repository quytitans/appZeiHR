"""Nhập nhân sự từ file Excel danh sách nhân sự của công ty (cùng tên cột với file Xuất Excel - export.py).

Gồm 3 bước, không giữ trạng thái (trình duyệt gửi lại file ở mỗi bước) và không lưu file trên server:
1. read_columns(): đọc tên cột của file, tự ghép các cột đúng tên chuẩn với trường nhân sự; người dùng chỉnh lại được.
2. preview(): đọc theo cách ghép cột đã chọn, chuẩn hóa và đánh giá từng dòng (thêm mới / đã có / lỗi). Không ghi DB.
3. import_row(): ghi ĐÚNG 1 người, kiểm tra trùng lại ngay trước khi ghi. Trình duyệt gọi lần lượt, xong người này
   mới tới người khác -> dừng giữa chừng thì những người đã xong vẫn trọn vẹn, nhập lại file sẽ tự bỏ qua họ.
"""

import io
import re
import unicodedata
import zipfile
from datetime import date, datetime, timedelta

from fastapi import HTTPException, status
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from pydantic import TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from app.common.dates import today_vn
from app.models.personnel import Department, Employee, EmployeeStatus, Gender, Position, PositionLevel
from app.modules.personnel import service
from app.modules.personnel.attachments import parse_drive_link
from app.modules.personnel.export import LEVEL_LABELS
from app.modules.personnel.schemas import (
    EMPLOYEE_REQUIRED_FIELDS,
    EmployeeAttachmentLink,
    EmployeeCreate,
    EmployeeImportColumn,
    EmployeeImportColumns,
    EmployeeImportField,
    EmployeeImportPreview,
    EmployeeImportPreviewRow,
    EmployeeImportProblem,
    EmployeeImportResult,
    EmployeeImportRow,
    check_required_field,
    is_valid_phone,
)

MAX_FILE_MB = 5
MAX_UNZIPPED_MB = 30  # mở đầy đủ (không phải read_only) mới đọc được link của ô, tốn bộ nhớ hơn
MAX_ROWS = 2000
HEADER_SEARCH_ROWS = 10

# Trường nhân sự -> tên cột chuẩn (theo file danh sách nhân sự của công ty). Tự ghép không phân biệt hoa/thường, dấu
# ("Giới tinh" = "Giới tính"); cột tên khác thì người dùng tự chọn ở bước ghép cột.
COLUMNS = {
    "department": "Phòng ban / Team",
    "full_name": "Họ và tên",
    "gender": "Giới tính",
    "position": "Chức danh",
    "position_level": "Zei Level",
    "date_of_birth": "Ngày sinh",
    "phone": "Số điện thoại",
    "major": "Chuyên môn nghiệp vụ",
    "national_id": "CCCD",
    "id_issue_date": "Ngày cấp CCCD",
    "id_issue_place": "Nơi cấp CCCD",
    "permanent_address": "Quê quán/Địa chỉ",
    "start_date": "Ngày nhận việc",
    "probation_days": "Số ngày thử việc",
    "probation_end_date": "Ngày hết thử việc",
    "probation_status": "Trạng thái thử việc",
    "probation_contract_status": "Đã ký HĐ thử việc?",
    "contract_signed_date": "Ngày ký HĐLĐ",
    "contract_number": "Số HĐLĐ",
    "contract_renewal_date": "Ngày tái ký HĐLĐ",
    "last_salary_raise_date": "Ngày được tăng lương gần nhất",
    "current_salary": "Mức lương hiện tại",
    "social_insurance_status": "Trạng thái BHXH",
    "social_insurance_start_date": "Ngày bắt đầu đóng BHXH",
    "termination_date": "Ngày nghỉ việc",
    "termination_reason": "Lý do nghỉ việc",
    "status": "Trạng thái NS",
    "notes": "Ghi chú",
    "bank_account_number": "Số tài khoản ngân hàng",
    "bank_name": "Ngân hàng",
    "facebook_url": "Link Facebook",
    "probation_contract": "HĐ thử việc",
    "employment_contract": "HĐLĐ",
    "confidentiality": "Cam kết/bảo mật",
    "hs_national_id": "HS - CCCD",
    "hs_resume": "HS - Sơ yếu lý lịch",
    "hs_health_certificate": "HS - Giấy khám sức khỏe",
    "hs_degree": "HS - Bằng cấp/chứng chỉ",
    "hs_birth_certificate": "HS - Giấy khai sinh",
    "hs_residence": "HS - Xác nhận cư trú",
    "hs_job_application": "HS - Đơn xin việc",
    "records_url": "Link hồ sơ",
    "records_note": "Note",
    # Không có trong file công ty nhưng có trong file xuất từ web
    "email": "Email",
}
# Cột chứa link Google Drive -> loại tài liệu trong hồ sơ. File được sao chép sang Drive của app (attachments.py)
LINK_FIELDS = {
    "probation_contract": "probation_contract",
    "employment_contract": "employment_contract",
    "confidentiality": "confidentiality",
    "records_url": "profile",
}
# Trường bắt buộc: phải ghép cột, và ô của người thêm mới không được trống / sai. Tên cột -> tên trường ở hồ sơ.
# Zei Level không nằm đây: tự lấy theo chức danh, chỉ cần cột này khi file có chức danh mới.
REQUIRED_FIELDS = {
    {"department_id": "department", "position_id": "position"}.get(name, name): name for name in EMPLOYEE_REQUIRED_FIELDS
}
# Dùng để biết người đó đã có trong hệ thống chưa
IDENTITY_FIELDS = ("phone", "national_id", "date_of_birth")
MAX_COLUMNS = 200
_MAPPING = TypeAdapter(dict[str, int | None])
SAMPLES = 3


_RECORD = {"du": "complete", "thieu": "missing"}
# Trường chọn sẵn -> {giá trị trong file (dạng _key): giá trị lưu}
CHOICES: dict[str, dict[str, object]] = {
    "gender": {"nam": Gender.MALE, "nu": Gender.FEMALE, "khac": Gender.OTHER},
    "position_level": {},  # điền ở dưới, sau khi có _key()
    "probation_status": {"dat": "passed", "khong dat": "failed", "dang thu viec": "in_progress"},
    "probation_contract_status": {"da ky": "signed", "chua ky": "unsigned"},
    "social_insurance_status": {"dang dong": "active", "chua dong": "inactive"},
    "status": {
        "dang lam": EmployeeStatus.ACTIVE,
        "dang lam viec": EmployeeStatus.ACTIVE,
        "dang thu viec": EmployeeStatus.PROBATION,
        "da nghi": EmployeeStatus.TERMINATED,
        "da nghi viec": EmployeeStatus.TERMINATED,
        "nghi viec": EmployeeStatus.TERMINATED,
    },
    **{field: _RECORD for field in COLUMNS if field.startswith("hs_")},
}


def _key(value: object) -> str:
    """Khóa so sánh chữ: bỏ dấu, chữ thường, gộp khoảng trắng và dấu câu."""
    text = unicodedata.normalize("NFD", str(value or "").replace("Đ", "D").replace("đ", "d"))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn").lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text).split())


CHOICES["position_level"] = {_key(label): level for level, label in LEVEL_LABELS.items()}


def _name_key(value: str) -> str:
    """Họ tên: giữ dấu (Hoa khác Hòa), chỉ bỏ khác biệt hoa/thường, khoảng trắng, cách gõ dấu."""
    return " ".join(unicodedata.normalize("NFC", value).lower().split())


def _department_key(value: object) -> str:
    return re.sub(r"^(chi nhanh|co so) ", "", _key(value))


def _text(value: object) -> str | None:
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return " ".join(unicodedata.normalize("NFC", str(value)).split()) or None


def _digits(value: object, length: int) -> str | None:
    """SĐT / CCCD: ô kiểu số bị Excel cắt số 0 đầu -> thêm lại cho đủ độ dài."""
    text = _text(value)
    if text is None:
        return None
    if isinstance(value, (int, float)):
        return text.zfill(length)
    # \u200b...: ký tự ẩn hay dính theo khi copy từ Zalo, web
    return re.sub(r"[\s.\-()'\u200b-\u200f\u202a-\u202e\u2060\ufeff]", "", text)


def _phone(value: object) -> str | None:
    """Số đúng dạng thì chuẩn hóa về 0xxxxxxxxx; sai dạng thì giữ nguyên như trong file để báo lỗi (check_required_field)."""
    phone = service.normalize_phone(_digits(value, 10))
    return phone if is_valid_phone(phone) else _text(value)


def _national_id(value: object) -> str | None:
    # Ô kiểu số: từ 10 chữ số trở lên là CCCD mất số 0 đầu, ngắn hơn là CMND 9 số
    national_id = _digits(value, 12 if isinstance(value, (int, float)) and value >= 1e9 else 9)
    # Sai dạng thì giữ nguyên như trong file để báo lỗi (check_required_field)
    return national_id if national_id and re.fullmatch(r"[0-9]{9}|[0-9]{12}", national_id) else _text(value)


def _parse_date(value: object) -> date | None:
    """None nếu trống hoặc không phải ngày. Chữ thì hiểu theo kiểu Việt Nam ngày/tháng/năm."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    match = re.fullmatch(r"(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})", _text(value) or "")
    if not match:
        return None
    try:
        return date(int(match[3]), int(match[2]), int(match[1]))
    except ValueError:
        return None


def _date(value: object, label: str) -> date | None:
    parsed = _parse_date(value)
    if parsed is None and _text(value):
        raise ValueError(f"{label} không hợp lệ: {_text(value)}")
    # Bắt lỗi gõ nhầm năm; ngày tái ký hợp đồng có thể ở vài năm tới
    if parsed and not 1930 <= parsed.year <= today_vn().year + 10:
        raise ValueError(f"{label} không hợp lệ: {parsed:%d/%m/%Y}")
    return parsed


def _number(value: object, label: str) -> int | None:
    """Số nguyên không âm. Chữ: chấp nhận dấu ngăn hàng nghìn và đơn vị tiền (15.000.000 đ)."""
    text = _text(value)
    if text is None:
        return None
    text = re.sub(r"\s*(vnđ|vnd|đồng|đ)$", "", text.lower())
    if not re.fullmatch(r"\d+|\d{1,3}([.,\s]\d{3})+", text):
        raise ValueError(f"{label} không hợp lệ: {_text(value)}")
    return int(re.sub(r"\D", "", text))


def _choice(value: object, field: str) -> object | None:
    text = _text(value)
    if text is None:
        return None
    if _key(text) not in CHOICES[field]:
        raise ValueError(f"{COLUMNS[field]} không hợp lệ: {text}")
    return CHOICES[field][_key(text)]


def _value(field: str, value: object) -> object | None:
    """Chuẩn hóa 1 ô theo kiểu của trường."""
    if field in CHOICES:
        return _choice(value, field)
    if field == "phone":
        return _phone(value)
    if field == "national_id":
        return _national_id(value)
    if field in ("probation_days", "current_salary"):
        return _number(value, COLUMNS[field])
    if field.startswith("date_") or field.endswith("_date"):
        return _date(value, COLUMNS[field])
    return _text(value)


# ---------- Bước 1: đọc file, ghép cột ----------


def _bad_file(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail)


def _open(content: bytes):
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            if sum(item.file_size for item in archive.infolist()) > MAX_UNZIPPED_MB * 1024 * 1024:
                raise _bad_file("File có nội dung quá lớn")
        # data_only: lấy giá trị đã tính của ô công thức
        return load_workbook(io.BytesIO(content), data_only=True)
    except HTTPException:
        raise
    except Exception as exc:
        raise _bad_file("Không đọc được file. Vui lòng dùng file Excel định dạng .xlsx") from exc


def _read_sheet(content: bytes, sheet_name: str | None) -> tuple[list[str], str, list[tuple], dict]:
    """(tên các trang tính, trang đang đọc, các dòng, {(dòng, cột): link gắn trên ô}). Không chọn trang thì lấy trang đầu tiên."""
    workbook = _open(content)
    try:
        names = [sheet.title for sheet in workbook.worksheets]
        if not names or (sheet_name is not None and sheet_name not in names):
            raise _bad_file("Không tìm thấy trang tính trong file")
        sheet = workbook[sheet_name] if sheet_name else workbook.worksheets[0]
        rows, links = [], {}
        last_row = min(sheet.max_row, MAX_ROWS + HEADER_SEARCH_ROWS + 1)
        for i, cells in enumerate(sheet.iter_rows(max_row=last_row, max_col=min(sheet.max_column, MAX_COLUMNS))):
            rows.append(tuple(cell.value for cell in cells))
            links.update(
                {(i, j): cell.hyperlink.target for j, cell in enumerate(cells) if cell.hyperlink and cell.hyperlink.target}
            )
        return names, sheet.title, rows, links
    finally:
        workbook.close()


def _header_index(rows: list[tuple], title: str) -> int:
    """Dòng tiêu đề = dòng khớp nhiều tên cột chuẩn nhất trong các dòng đầu; không dòng nào khớp thì lấy dòng đầu tiên
    có từ 2 ô chữ (bỏ qua dòng tên bảng nằm trên)."""
    names = {_key(name) for name in COLUMNS.values()}
    head = rows[:HEADER_SEARCH_ROWS]
    scores = [len(names & {_key(cell) for cell in row}) for row in head]
    if any(scores):
        return scores.index(max(scores))
    for index, row in enumerate(head):
        if sum(isinstance(cell, str) and bool(cell.strip()) for cell in row) >= 2:
            return index
    raise _bad_file(f"Trang tính “{title}” không có dòng tên cột")


def _sample(value: object) -> str | None:
    text = f"{value:%d/%m/%Y}" if isinstance(value, date) else _text(value)
    return text[:60] if text else None


def read_columns(content: bytes, sheet_name: str | None) -> EmployeeImportColumns:
    names, title, rows, _ = _read_sheet(content, sheet_name)
    header = _header_index(rows, title)
    columns: list[EmployeeImportColumn] = []
    for index in range(max(len(row) for row in rows)):
        name = _text(rows[header][index]) if index < len(rows[header]) else None
        values = (_sample(row[index]) for row in rows[header + 1 :] if index < len(row))
        samples = list(dict.fromkeys(filter(None, values)))[:SAMPLES]
        if name or samples:
            columns.append(
                EmployeeImportColumn(index=index, letter=get_column_letter(index + 1), title=name or "", samples=samples)
            )
    by_key: dict[str, int] = {}
    for column in columns:
        if column.title:
            by_key.setdefault(_key(column.title), column.index)
    return EmployeeImportColumns(
        sheets=names,
        sheet=title,
        columns=columns,
        fields=[
            EmployeeImportField(field=field, label=label, required=field in REQUIRED_FIELDS)
            for field, label in COLUMNS.items()
        ],
        mapping={field: by_key.get(_key(label)) for field, label in COLUMNS.items()},
    )


def parse_mapping(text: str) -> dict[str, int]:
    """Cách ghép cột người dùng chọn: {trường: vị trí cột}, chỉ giữ trường có ghép."""
    try:
        mapping = {k: v for k, v in _MAPPING.validate_json(text).items() if v is not None}
    except ValidationError as exc:
        raise _bad_file("Cách ghép cột không hợp lệ") from exc
    if not set(mapping) <= set(COLUMNS) or not all(0 <= index < MAX_COLUMNS for index in mapping.values()):
        raise _bad_file("Cách ghép cột không hợp lệ")
    if len(set(mapping.values())) < len(mapping):
        raise _bad_file("Một cột trong file đang được ghép cho nhiều trường")
    missing = [COLUMNS[field] for field in REQUIRED_FIELDS if field not in mapping]
    if missing:
        raise _bad_file(f"Chưa chọn cột cho: {', '.join(missing)}")
    return mapping


# ---------- Trùng ----------


class _Existing:
    """Người đã có trong hệ thống (và các dòng đứng trước trong file), tra theo SĐT / CCCD / họ tên + ngày sinh."""

    def __init__(self, db: Session):
        self.index: dict[tuple, str] = {}
        self.ids: dict[str, int] = {}  # mô tả người đã có -> id
        rows = db.query(
            Employee.id, Employee.employee_code, Employee.full_name, Employee.phone, Employee.national_id, Employee.date_of_birth
        )
        for employee_id, code, name, phone, national_id, birthday in rows:
            owner = f"nhân viên {code} ({name})"
            self.ids[owner] = employee_id
            self.add(owner, name, phone, national_id, birthday)

    @staticmethod
    def _keys(name: str, phone: str | None, national_id: str | None, birthday: date | None) -> list[tuple[str, tuple]]:
        keys: list[tuple[str, tuple]] = []
        phone = service.normalize_phone(phone)
        if phone:
            keys.append(("số điện thoại", ("phone", phone)))
        if national_id:
            keys.append(("CCCD", ("national_id", national_id)))
        if name and birthday:
            keys.append(("họ tên và ngày sinh", ("person", _name_key(name), birthday)))
        return keys

    def add(self, owner: str, name: str, phone: str | None, national_id: str | None, birthday: date | None) -> None:
        for _, key in self._keys(name, phone, national_id, birthday):
            self.index.setdefault(key, owner)

    def find(self, row: EmployeeImportRow) -> tuple[str | None, int | None]:
        """(câu mô tả trùng với ai, id người đó). Chưa có -> (None, None); trùng nhiều người thì không rõ là ai -> id None."""
        matches: dict[str, list[str]] = {}
        for label, key in self._keys(row.full_name, row.phone, row.national_id, row.date_of_birth):
            if key in self.index:
                matches.setdefault(self.index[key], []).append(label)
        text = "; ".join(f"Trùng {', '.join(labels)} với {owner}" for owner, labels in matches.items()) or None
        return text, self.ids.get(next(iter(matches))) if len(matches) == 1 else None


# ---------- Bước 2: xem trước ----------


def _read_links(raw: dict, targets: dict[str, str], warnings: list[str]) -> list[EmployeeAttachmentLink]:
    """Link Drive ở các cột file đính kèm: link gắn trên ô, không có thì lấy chữ trong ô nếu là link."""
    links = []
    for field, doc_type in LINK_FIELDS.items():
        text = _text(raw[field])
        url = targets.get(field) or text
        if url is None:
            continue
        drive_id = parse_drive_link(url)
        if drive_id:
            links.append(EmployeeAttachmentLink(doc_type=doc_type, label=COLUMNS[field], drive_id=drive_id))
        else:
            warnings.append(f"{COLUMNS[field]}: ô không có link Google Drive nên không lấy được file")
    return links


def _settle(values: dict, warnings: list[str]) -> None:
    """Các ô liên quan nhau trong 1 dòng: xử lý phần mâu thuẫn, không bỏ dữ liệu mà không báo."""
    if values["status"] is None:
        values["status"] = EmployeeStatus.ACTIVE
    elif values["status"] == EmployeeStatus.PROBATION:
        # Web tự tính "đang thử việc" từ trạng thái thử việc
        values["status"] = EmployeeStatus.ACTIVE
        if values["probation_status"] is None:
            values["probation_status"] = "in_progress"
    if values["status"] != EmployeeStatus.TERMINATED:
        # Ngày nghỉ dự kiến của người còn làm: hồ sơ chỉ lưu ngày nghỉ khi đã nghỉ việc -> giữ lại ở Ghi chú
        planned = []
        if values["termination_date"]:
            planned.append(f"{COLUMNS['termination_date']}: {values['termination_date']:%d/%m/%Y}")
        if values["termination_reason"]:
            planned.append(f"{COLUMNS['termination_reason']}: {values['termination_reason']}")
        if planned:
            values["notes"] = "; ".join(filter(None, [values["notes"], *planned]))
            warnings.append("Còn đang làm nên ngày / lý do nghỉ việc được đưa vào Ghi chú")
        values["termination_date"] = values["termination_reason"] = None

    start, days, end = values["start_date"], values["probation_days"], values["probation_end_date"]
    if start and days is not None and days <= 3650:
        expected = start + timedelta(days=days)
        if end and end != expected:
            warnings.append(f"Ngày hết thử việc tính lại là {expected:%d/%m/%Y} (ngày nhận việc + số ngày thử việc)")
        values["probation_end_date"] = expected


def _required_errors(values: dict) -> list[str]:
    """Trường bắt buộc còn trống hoặc sai. Trường đã lỗi định dạng từ trước (không có trong values) thì bỏ qua."""
    errors = []
    for field, name in REQUIRED_FIELDS.items():
        if field in values:
            try:
                check_required_field(name, values[field])
            except ValueError as exc:
                errors.append(str(exc))
    return errors


def preview(
    db: Session, content: bytes, sheet_name: str | None, mapping: dict[str, int], can_create_positions: bool
) -> EmployeeImportPreview:
    _, title, rows, hyperlinks = _read_sheet(content, sheet_name)
    header = _header_index(rows, title)

    departments = {_department_key(d.name): d for d in db.query(Department)}
    positions = {_key(p.title): p for p in db.query(Position)}
    existing = _Existing(db)
    new_positions: dict[str, tuple[str, PositionLevel]] = {}
    problems: dict[str, list[int]] = {}  # lý do lỗi -> các dòng
    result: list[EmployeeImportPreviewRow] = []

    for number, cells in enumerate(rows[header + 1 :], start=header + 2):
        raw = dict.fromkeys(COLUMNS)
        raw.update({field: cells[i] for field, i in mapping.items() if i < len(cells)})
        targets = {f: hyperlinks[number - 1, i] for f, i in mapping.items() if (number - 1, i) in hyperlinks}
        # Dòng trống / dòng chỉ kéo sẵn công thức, số thứ tự, phòng ban
        if not any(_text(raw[field]) for field in ("full_name", *IDENTITY_FIELDS)):
            continue
        out = EmployeeImportPreviewRow(
            row_number=number,
            full_name=_text(raw["full_name"]) or "",
            phone=_text(raw["phone"]),
            national_id=_text(raw["national_id"]),
            department=_text(raw["department"]),
            position=_text(raw["position"]),
            status="error",
        )
        result.append(out)

        # Gom mọi lỗi của dòng để sửa file 1 lần
        errors: list[str] = []
        values: dict[str, object | None] = {}
        for field, cell in raw.items():
            if field in LINK_FIELDS:
                continue
            try:
                values[field] = _value(field, cell)
            except ValueError as exc:
                errors.append(str(exc))
        department = departments.get(_department_key(raw["department"]))
        if department is not None:
            out.department = department.name
        elif out.department:
            errors.append(f"Chưa có phòng ban “{out.department}” trong hệ thống")
        required_errors = _required_errors(values)

        def reject(reasons: list[str]) -> None:
            out.message = "; ".join(reasons)
            for reason in dict.fromkeys(reasons):
                problems.setdefault(reason, []).append(number)

        if errors or not out.full_name:
            reject(errors + required_errors)
            continue

        _settle(values, out.warnings)
        if isinstance(raw["bank_account_number"], (int, float)):
            out.warnings.append("Số tài khoản đang là ô kiểu số, kiểm tra lại số 0 ở đầu")
        out.links = _read_links(raw, targets, out.warnings)
        records_url = targets.get("records_url") or _text(raw["records_url"]) or ""
        values["records_url"] = records_url if re.fullmatch(r"https?://\S{1,490}", records_url) else None
        file_level = values.pop("position_level")
        del values["department"], values["position"]
        position = positions.get(_key(out.position)) if out.position else None
        try:
            row = EmployeeImportRow(
                **values,
                department_id=department.id if department else None,
                position_title=position.title if position else out.position,
                position_level=position.level if position else file_level,
            )
        except ValidationError as exc:
            labels = {**COLUMNS, "position_title": COLUMNS["position"]}
            bad = dict.fromkeys(labels.get(str(e["loc"][0]), str(e["loc"][0])) for e in exc.errors())
            reject([f"Không hợp lệ hoặc quá dài: {', '.join(bad)}"])
            continue

        out.phone, out.national_id, out.position = row.phone, row.national_id, row.position_title
        out.position_level = row.position_level
        duplicate, out.employee_id = existing.find(row)
        if duplicate:
            # Người đã có thì bỏ qua, không ghi gì -> không cần đủ trường bắt buộc
            out.status, out.message = "exists", duplicate
            out.data = row if out.employee_id else None
            continue
        new_position = None
        if row.position_title and position is None:
            # Dòng sau viết khác hoa/thường, khác level thì theo dòng đầu tiên nhập được
            new_position = new_positions.get(_key(row.position_title))
            if new_position is None and not can_create_positions:
                required_errors.append(f"Chưa có chức danh “{row.position_title}”, cần quản trị hệ thống thêm trước")
            elif new_position is None and file_level is None:
                required_errors.append(f"Chức danh mới “{row.position_title}” chưa có Zei Level")
            new_position = new_position or (row.position_title, file_level)
        if required_errors:
            reject(required_errors)
            continue
        if new_position:
            new_positions[_key(row.position_title)] = new_position
            row.position_title, row.position_level = new_position
            out.position, out.position_level = new_position
        if file_level and file_level != row.position_level:
            out.warnings.append(
                f"Zei Level lấy theo chức danh là {LEVEL_LABELS[row.position_level]} (file ghi {LEVEL_LABELS[file_level]})"
            )
        # Chỉ dòng nhập được mới tính là "đã có" với các dòng sau
        existing.add(f"dòng {number} trong file", row.full_name, row.phone, row.national_id, row.date_of_birth)
        out.status, out.data = "new", row

    if not result:
        raise _bad_file(f"Trang tính “{title}” không có dòng nhân sự nào")
    if len(result) > MAX_ROWS:
        raise _bad_file(f"File có quá {MAX_ROWS} dòng, vui lòng tách nhỏ")
    return EmployeeImportPreview(
        rows=result,
        problems=[
            EmployeeImportProblem(message=message, row_numbers=numbers)
            for message, numbers in sorted(problems.items(), key=lambda item: -len(item[1]))
        ],
        new_positions=[f"{title} ({LEVEL_LABELS[level]})" for title, level in new_positions.values()],
    )


def problems_hint(problems: list[EmployeeImportProblem]) -> str:
    """Cách xử lý, ghi kèm trong nhật ký lỗi."""
    missing = [p.message.startswith(("Chưa có phòng ban", "Chưa có chức danh", "Chức danh mới")) for p in problems]
    hints = []
    if any(missing):
        hints.append(
            "Thêm phòng ban / chức danh còn thiếu (kèm Zei Level) ở Hồ sơ nhân sự › Phòng ban & chức danh (hoặc sửa tên trong file), rồi nhập lại."
        )
    if not all(missing):
        hints.append("Sửa các ô sai trong file Excel theo số dòng bên dưới, rồi nhập lại.")
    return " ".join(hints)


# ---------- Bước 3: ghi 1 người ----------


def import_row(db: Session, row: EmployeeImportRow, can_create_positions: bool) -> EmployeeImportResult:
    """Kiểm tra trùng lại rồi thêm 1 người kèm tài khoản; đã có người trùng thì không ghi gì. Người gọi phải giữ service.identity_lock(db)."""
    if row.department_id is not None and db.get(Department, row.department_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Phòng ban không còn tồn tại")
    duplicate, employee_id = _Existing(db).find(row)
    if duplicate:
        return EmployeeImportResult(created=False, employee_id=employee_id, message=duplicate)

    # Kiểm tra đủ trường bắt buộc TRƯỚC khi tạo chức danh mới. Bước xem trước đã chặn, đây là lớp chặn cuối
    values = row.model_dump(exclude={"position_title", "position_level"})
    errors = []
    for name in EMPLOYEE_REQUIRED_FIELDS:
        try:
            check_required_field(name, row.position_title if name == "position_id" else values[name])
        except ValueError as exc:
            errors.append(str(exc))
    if errors:
        raise _bad_file("; ".join(errors))

    position_id = None
    if row.position_title:
        position = next((p for p in db.query(Position) if _key(p.title) == _key(row.position_title)), None)
        if position is None:
            if not can_create_positions:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN, detail=f"Chưa có chức danh “{row.position_title}”"
                )
            if row.position_level is None:
                raise _bad_file(f"Chức danh mới “{row.position_title}” chưa có Zei Level")
            position = Position(title=row.position_title, level=row.position_level)
            db.add(position)
            db.commit()
        position_id = position.id
    payload = EmployeeCreate(**values, position_id=position_id)
    employee, _ = service.create_employee(db, payload)
    return EmployeeImportResult(created=True, employee_id=employee.id, employee_code=employee.employee_code)
