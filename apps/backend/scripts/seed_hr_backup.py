"""Seed phòng ban -> chức danh -> nhân sự từ file sao lưu của web nhân sự cũ (HKmedi-sao-luu-<ngày>.json).

File sao lưu chứa CCCD, lương... nên KHÔNG chép vào repo hay để lại trên server: truyền qua stdin.
Mặc định CHỈ CHẠY THỬ (in ra sẽ làm gì, không ghi); thêm --apply mới ghi vào DB.

    docker exec -i <container backend> python scripts/seed_hr_backup.py          < HKmedi-sao-luu-2026-12-26.json
    docker exec -i <container backend> python scripts/seed_hr_backup.py --apply  < HKmedi-sao-luu-2026-12-26.json

  1. Phòng ban: khối văn phòng lấy "dept", khối cơ sở lấy "branch". Mã phòng ban ở seed_data/departments.json;
     phòng ban đã có (cùng mã) được đổi tên theo file đó.
  2. Chức danh: thêm chức danh chưa có (không phân biệt hoa/thường, dấu); cấp duyệt lấy theo bảng quy đổi
     seed_data/positions.json, không có trong bảng thì là "Nhân viên". Chức danh đã có giữ nguyên.
  3. Nhân sự, nhận ra người đã có bằng CCCD / SĐT / họ tên + ngày sinh (như nhập Excel trên web):
     - Đã có: phòng ban + chức danh lấy theo file, các trường khác CHỈ điền khi hồ sơ đang trống. Không đổi trạng
       thái làm việc và tài khoản.
     - Chưa có: tạo hồ sơ kèm tài khoản qua service.create_employee (người đã nghỉ việc thì tài khoản bị khóa).
     - Không chắc là ai (trùng nhiều người, hoặc trùng họ tên mà khác CCCD / SĐT / ngày sinh): bỏ qua và in ra.

Bỏ qua mọi mục có file (docs, licenses) và phần app chưa có chỗ lưu (tài sản, lịch sử, mã nhân viên cũ).
Chạy lại được: người đã seed sẽ được nhận ra, không tạo trùng.
"""

import json
import os
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

from sqlalchemy.orm import Session

from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.personnel import Department, Employee, EmployeeStatus, Gender, Position
from app.modules.personnel import service
from app.modules.personnel.importer import _department_key, _Existing, _key, _name_key, _phone, _text
from app.modules.personnel.schemas import EmployeeDraft, EmployeeImportRow
from scripts.seed_position_levels import position_config, position_levels

DEPARTMENTS_FILE = ROOT / "seed_data" / "departments.json"
GENDERS = {"nam": Gender.MALE, "nu": Gender.FEMALE}
# "Không áp dụng", "Thai sản", "Đã chốt sổ" không có giá trị tương ứng trong app -> giữ ở Ghi chú
SOCIAL_INSURANCE = {"dang dong": "active", "chua dong": "inactive"}
RECORD_STATUS = {"du": "complete", "thieu": "missing"}
RECORDS = {
    "cccd": "hs_national_id",
    "so yeu ly lich": "hs_resume",
    "giay kham suc khoe": "hs_health_certificate",
    "bang cap chung chi": "hs_degree",
    "giay khai sinh": "hs_birth_certificate",
    "xac nhan cu tru": "hs_residence",
    "don xin viec": "hs_job_application",
}
PROBATION = "Thử việc"


# ---------- Đọc 1 người trong file -> các trường của Employee ----------


def _iso(value: str | None) -> date | None:
    """"2026-12-26", hoặc "2026-12" (tháng bắt đầu đóng BHXH) = ngày 1 của tháng."""
    if not value:
        return None
    return date.fromisoformat(f"{value}-01" if len(value) == 7 else value)


def _national_id(value: str | None) -> str | None:
    """Ô ghi cả CMND cũ lẫn CCCD thì lấy CCCD 12 số. Không có số nào đúng dạng -> None."""
    numbers = re.findall(r"\d+", value or "")
    return next((n for length in (12, 9) for n in numbers if len(n) == length), None)


def _phone_number(value: str | None) -> str | None:
    if re.fullmatch(r"[1-9]\d{8}", value or ""):  # mất số 0 đầu do từng nằm trong ô kiểu số của Excel
        value = f"0{value}"
    return _phone(value)


def _read_note(note: str) -> dict:
    """Ghi chú của file gom nhiều thứ: tách bảng kiểm hồ sơ giấy và BHXH về đúng trường, phần còn lại giữ ở notes."""
    values: dict[str, object] = {}
    rest = []
    for line in filter(None, (line.strip() for line in note.splitlines())):
        key = _key(line)
        if key.startswith("ho so giay theo file nguon"):
            for name, status in re.findall(r"([^:,.]+):\s*(Đủ|Thiếu)", line):
                values[RECORDS[_key(name)]] = RECORD_STATUS[_key(status)]
        elif key.startswith("bhxh theo file nguon"):
            text = line.split(":", 1)[1].strip(" .")
            values["social_insurance_status"] = SOCIAL_INSURANCE.get(_key(text))
            if values["social_insurance_status"] is None:
                rest.append(f"BHXH: {text}")
        elif key.startswith(("link ho so", "trung ma nhan vien")):
            continue  # tên thư mục file gốc (không phải link) / mã của web cũ, app tự sinh mã riêng
        else:
            rest.append(line)
    values["notes"] = "\n".join(rest) or None
    return values


def read_person(raw: dict) -> dict:
    """Các trường của Employee, chưa có department_id / position_id."""
    contracts = sorted(raw.get("contracts") or [], key=lambda c: c["start"])
    probation = next((c for c in contracts if c["type"] == PROBATION), None)
    labor = [c for c in contracts if c["type"] != PROBATION]
    salaries = sorted(raw.get("salaries") or [], key=lambda s: s["date"])
    values = {
        "full_name": _text(raw["name"]),
        "level": position_levels().get(_key(raw.get("position"))),
        "gender": GENDERS.get(_key(raw["gender"])),
        "date_of_birth": _iso(raw.get("dob")),
        "phone": _phone_number(raw.get("phone")),
        "email": _text(raw.get("email")),
        "national_id": _national_id(raw.get("cccd")),
        "id_issue_date": _iso(raw.get("cccdDate")),
        "id_issue_place": _text(raw.get("cccdPlace")),
        "permanent_address": _text(raw.get("hometown")) or _text(raw.get("address")),
        "major": _text(raw.get("major")),
        "facebook_url": _text(raw.get("facebook")),
        "start_date": _iso(raw.get("startDate")),
        "social_insurance_start_date": _iso(raw.get("bhxhFrom")),
        "current_salary": salaries[-1]["amount"] if salaries else None,
        # Mục lương đầu tiên là mức ban đầu, từ mục thứ 2 mới là lần tăng
        "last_salary_raise_date": _iso(salaries[-1]["date"]) if len(salaries) > 1 else None,
        **_read_note(raw.get("note") or ""),
    }
    if probation and probation.get("end"):
        start, end = _iso(probation["start"]), _iso(probation["end"])
        values.update(probation_days=(end - start).days, probation_end_date=end)
    if labor:
        values.update(
            probation_status="passed",  # đã ký HĐLĐ
            contract_signed_date=_iso(labor[0]["start"]),
            contract_number=_text(labor[-1].get("number")),
            contract_renewal_date=_iso(labor[-1].get("end")),  # hết hạn hợp đồng = ngày phải tái ký
        )
    leaving = raw.get("exit") or {}
    if leaving.get("date"):
        values.update(
            status=EmployeeStatus.TERMINATED,
            termination_date=_iso(leaving["date"]),
            termination_reason=": ".join(filter(None, (_text(leaving.get("type")), _text(leaving.get("reason"))))) or None,
        )
    if raw.get("cccd") and not values["national_id"]:
        values["notes"] = "\n".join(filter(None, (values["notes"], f"CCCD trong file nguồn: {raw['cccd']}")))
    # Kiểm tra dữ liệu bằng đúng schema nhập Excel của app
    row = EmployeeImportRow(**{k: v for k, v in values.items() if v is not None})
    return row.model_dump(exclude={"position_title", "department_id"}, exclude_unset=True)


# ---------- Ghi ----------


def _department_name(raw: dict) -> str:
    return raw.get("dept") or raw.get("branch") or ""


def seed_departments(db: Session, people: list[dict]) -> dict[str, int]:
    """Trả về {khóa tên: id}. Phòng ban chưa khai trong departments.json thì dừng: cần đặt mã trước."""
    rows = json.loads(DEPARTMENTS_FILE.read_text(encoding="utf-8"))
    missing = {_department_name(p) for p in people} - {""}
    missing = {name for name in missing if _department_key(name) not in {_department_key(r["name"]) for r in rows}}
    if missing:
        sys.exit(f"Phòng ban chưa có mã, thêm vào seed_data/departments.json rồi chạy lại: {', '.join(sorted(missing))}")
    ids = {}
    print("1. PHÒNG BAN")
    for row in rows:
        department = db.query(Department).filter(Department.code == row["code"]).first()
        if department is None:
            department = Department(**row)
            db.add(department)
            print(f"   + {row['name']} ({row['code']})")
        elif department.name != row["name"]:
            print(f"   ~ {department.name} -> {row['name']}")
            department.name = row["name"]
        db.flush()
        ids[_department_key(row["name"])] = department.id
    return ids


def seed_positions(db: Session, people: list[dict]) -> dict[str, int]:
    """Trả về {khóa tên: id}. "Lễ tân" / "Lễ Tân" là 1 chức danh, lấy cách viết gặp nhiều nhất."""
    ids = {_key(p.title): p.id for p in db.query(Position).order_by(Position.id.desc())}
    spellings: dict[str, Counter] = {}
    for person in people:
        if title := _text(person.get("position")):
            spellings.setdefault(_key(title), Counter())[title] += 1
    config = position_config()
    print("2. CHỨC DANH")
    added = []
    for key, titles in spellings.items():
        if key not in ids:
            title = titles.most_common(1)[0][0]
            position = Position(title=title[0].upper() + title[1:], **config.get(key, {}))
            db.add(position)
            db.flush()
            ids[key] = position.id
            added.append(position.title)
    print(f"   + {len(added)}: {', '.join(added) or 'không có'}")
    return ids


def _update(employee: Employee, values: dict, department_id: int | None, position_id: int | None) -> list[str]:
    """Trả về tên các trường đã đổi."""
    changed = []
    for field, value in (("department_id", department_id), ("position_id", position_id)):
        if value is not None and getattr(employee, field) != value:
            setattr(employee, field, value)
            changed.append(field)
    skipped = {"full_name", "status", "termination_date", "termination_reason"}
    for field, value in values.items():
        if field not in skipped and value is not None and getattr(employee, field) in (None, ""):
            setattr(employee, field, value)
            changed.append(field)
    if changed:
        service._normalize(employee)
    return changed


def seed_employees(
    db: Session, people: list[dict], departments: dict[str, int], positions: dict[str, int], apply: bool
) -> None:
    # Đọc và kiểm tra toàn bộ trước khi ghi: 1 người sai thì dừng ngay, không seed dở dang
    parsed = [(p, read_person(p)) for p in people]
    print("3. NHÂN SỰ")
    existing = _Existing(db)
    before = {e.id: _name_key(e.full_name) for e in db.query(Employee)}
    matches = [existing.find(EmployeeImportRow(**values)) for _, values in parsed]
    matched = {employee_id for _, employee_id in matches}
    # Người trong hệ thống không khớp ai trong file: trùng họ tên với họ thì có thể là cùng 1 người sai số giấy tờ
    unmatched_names = {name for i, name in before.items() if i not in matched}
    seen: set[int] = set()
    created = unchanged = 0
    fields: Counter = Counter()
    updated = 0
    warnings: list[str] = []

    for (raw, values), (match, employee_id) in zip(parsed, matches):
        name = values["full_name"]
        department_id = departments.get(_department_key(_department_name(raw)))
        position_id = positions.get(_key(raw.get("position")))
        if match and (employee_id is None or employee_id in seen):
            warnings.append(f"BỎ QUA {name}: {match}")
            continue
        if employee_id is None and _name_key(name) in unmatched_names:
            warnings.append(f"BỎ QUA {name}: đã có người cùng họ tên nhưng khác CCCD, SĐT, ngày sinh - cần xem tay")
            continue

        if employee_id is None:
            created += 1
            if not values.get("national_id"):
                warnings.append(f"{name}: thêm mới nhưng không có CCCD hợp lệ")
            if apply:
                service.create_employee(
                    db, EmployeeDraft(**values, department_id=department_id, position_id=position_id)
                )
            continue

        seen.add(employee_id)
        employee = db.get(Employee, employee_id)
        if _name_key(employee.full_name) != _name_key(name):
            warnings.append(f"{employee.employee_code}: tên trong hệ thống ({employee.full_name}) khác file ({name})")
        if values.get("status") == EmployeeStatus.TERMINATED and employee.status != EmployeeStatus.TERMINATED:
            warnings.append(f"{employee.employee_code} ({name}): file ghi đã nghỉ việc, hệ thống đang làm - KHÔNG tự đổi")
        changed = _update(employee, values, department_id, position_id)
        fields.update(changed)
        updated += bool(changed)
        unchanged += not changed
        if apply:
            db.commit()

    print(f"   Thêm mới {created}, cập nhật {updated}, không có gì để đổi {unchanged}")
    print(f"   Trường được cập nhật: {dict(fields.most_common()) or 'không có'}")
    absent = [i for i in before if i not in seen]
    print(f"   Có trong hệ thống mà không khớp ai trong file: {len(absent)}")
    for warning in warnings:
        print(f"   ! {warning}")


def main() -> None:
    apply = "--apply" in sys.argv
    if sys.stdin.isatty():
        sys.exit("Truyền file sao lưu qua stdin: python scripts/seed_hr_backup.py [--apply] < file.json")
    people = json.loads(sys.stdin.buffer.read().decode("utf-8-sig"))["employees"]
    print(f"{'GHI VÀO DB' if apply else 'CHẠY THỬ (không ghi)'} - {len(people)} người trong file")
    db = SessionLocal()
    try:
        with service.identity_lock(db):
            departments = seed_departments(db, people)
            positions = seed_positions(db, people)
            if apply:
                db.commit()
            # Chạy thử: phòng ban / chức danh mới chỉ nằm trong transaction này, rollback ở cuối
            seed_employees(db, people, departments, positions, apply)
    finally:
        db.rollback()
        db.close()


if __name__ == "__main__":
    main()
