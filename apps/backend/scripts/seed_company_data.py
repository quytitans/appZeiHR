"""Seed dữ liệu THẬT của công ty từ apps/backend/seed_data/ (dựng từ Google Sheet danh sách nhân sự):

  1. departments.json - phòng ban trong file + Ban Giám đốc (BOD)
  2. positions.json   - chức danh trong file + CEO, Admin
  3. employees.json   - nhân sự; mỗi người được tạo kèm tài khoản đăng nhập (mã tự sinh, mật khẩu mặc định,
     phải đổi ở lần đăng nhập đầu) qua đúng service.create_employee của app
  4. document_groups.json - nhóm nghiệp vụ + danh mục của Tài liệu văn bản ban hành (không kèm tài liệu), phân quyền
     mặc định như nhóm tạo trên web
  5. "documents" của từng người trong employees.json - bản gốc nằm trên Drive của HR, được sao chép sang thư
     mục Drive riêng tư của app rồi gắn vào hồ sơ (EmployeeDocument.drive_file_id), xem/tải như file upload tay

employees.json chứa CCCD, số tài khoản, địa chỉ... nên bị .gitignore / .dockerignore chặn: chép tay sang máy khác,
KHÔNG đưa lên git.

Chạy (sau alembic upgrade head + scripts/seed.py):
    docker compose exec backend python scripts/seed_company_data.py               # đủ 5 bước
    docker compose exec backend python scripts/seed_company_data.py --skip-files  # bỏ bước 5

Chạy lại được: phòng ban đã có (cùng mã) được đổi tên theo file seed; chức danh / nhân viên / nhóm tài liệu đã có thì bỏ qua (không
ghi đè dữ liệu đã sửa trên web); file đã
sao chép vào thư mục Drive của app (đánh dấu bằng appProperties) thì dùng lại, không tạo bản thứ hai. Vì vậy 2 DB
dùng chung 1 thư mục Drive (cùng GOOGLE_DRIVE_FOLDER_ID) sẽ dùng CHUNG file: xóa file ở DB này thì DB kia mất theo.
"""

import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

from sqlalchemy.orm import Session

from app.common import google_drive
from app.common.access import DOCUMENT_GROUP_DEFAULT_KEY, default_positions
from app.core.config import settings
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.document import DEFAULT_CATEGORY_NAME, DocumentCategory, DocumentGroup
from app.models.personnel import ApprovalLevel, Department, Employee, EmployeeDocument, Position
from app.modules.personnel import service
from app.modules.personnel.schemas import EmployeeDraft

DATA_DIR = ROOT / "seed_data"
# Đánh dấu trên file Drive do script này tạo: SOURCE_PROPERTY = id file gốc
SOURCE_PROPERTY = "seedSourceId"
MARKER = {"seed": "employee_document"}
PARALLEL_COPIES = 5


def _load(name: str) -> list[dict]:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def seed_departments(db: Session) -> dict[str, int]:
    """Trả về {mã phòng ban: id}. Phòng ban đã có (cùng mã) thì cập nhật tên theo file seed."""
    created = renamed = 0
    for row in _load("departments.json"):
        department = db.query(Department).filter(Department.code == row["code"]).first()
        if department is None:
            db.add(Department(**row))
            created += 1
        elif department.name != row["name"]:
            department.name = row["name"]
            renamed += 1
    db.commit()
    print(f"1. Phòng ban: thêm {created}, đổi tên {renamed}")
    return {d.code: d.id for d in db.query(Department)}


def seed_positions(db: Session) -> dict[str, int]:
    created = 0
    for row in _load("positions.json"):
        if db.query(Position).filter(Position.title == row["title"]).first() is None:
            db.add(
                Position(
                    title=row["title"],
                    approval_level=ApprovalLevel(row["approval_level"]),
                )
            )
            created += 1
    db.commit()
    print(f"2. Chức danh: thêm {created}")
    return {p.title: p.id for p in db.query(Position)}


def seed_employees(db: Session, departments: dict[str, int], positions: dict[str, int]) -> list[tuple[int, list[dict]]]:
    """Trả về [(id nhân viên, danh sách file của người đó)]. Nhận ra người đã có bằng CCCD."""
    # Kiểm tra toàn bộ trước khi ghi: 1 dòng sai thì dừng ngay, không seed dở dang
    levels = {row["title"]: row["level"] for row in _load("positions.json")}
    parsed = []
    for row in _load("employees.json"):
        payload = EmployeeDraft(
            **{"level": levels.get(row["position"]), **row["profile"]},
            department_id=departments[row["department"]],
            position_id=positions[row["position"]],
        )
        if not payload.national_id:
            raise ValueError(f"Dòng mã {row['sheet_code']} thiếu CCCD - không nhận diện được khi chạy lại")
        parsed.append((payload, row["documents"]))

    created = 0
    result = []
    for payload, documents in parsed:
        employee = db.query(Employee).filter(Employee.national_id == payload.national_id).first()
        if employee is None:
            employee, _ = service.create_employee(db, payload)
            created += 1
        result.append((employee.id, documents))
    print(f"3. Nhân sự: thêm {created}, đã có sẵn {len(result) - created}")
    return result


def seed_document_groups(db: Session) -> None:
    created = 0
    for row in _load("document_groups.json"):
        if db.query(DocumentGroup).filter(DocumentGroup.code == row["code"]).first() is not None:
            continue
        categories = [DocumentCategory(name=name) for name in row.pop("categories")]
        categories.append(DocumentCategory(name=DEFAULT_CATEGORY_NAME, is_default=True))
        db.add(
            DocumentGroup(
                **row, categories=categories, allowed_positions=default_positions(db, DOCUMENT_GROUP_DEFAULT_KEY)
            )
        )
        created += 1
    db.commit()
    print(f"4. Nhóm tài liệu: thêm {created}")


def _copied_files() -> dict[str, dict]:
    """File script này đã sao chép vào thư mục của app: {id file gốc: file}."""
    marker_key, marker_value = next(iter(MARKER.items()))
    params = {
        "q": f"'{settings.GOOGLE_DRIVE_FOLDER_ID}' in parents and trashed=false"
        f" and appProperties has {{key='{marker_key}' and value='{marker_value}'}}",
        "fields": "nextPageToken,files(id,size,appProperties)",
        "pageSize": 1000,
        "supportsAllDrives": "true",
        "includeItemsFromAllDrives": "true",
    }
    found: dict[str, dict] = {}
    while True:
        response = google_drive._request("GET", google_drive.FILES_URL, params=params)
        if response.status_code != 200:
            raise google_drive._to_error(response)
        data = response.json()
        found.update({f["appProperties"][SOURCE_PROPERTY]: f for f in data["files"]})
        if not data.get("nextPageToken"):
            return found
        params["pageToken"] = data["nextPageToken"]


def _copy(document: dict) -> dict:
    """Sao chép 1 file vào thư mục riêng tư của app (bản sao không mang theo quyền chia sẻ của bản gốc)."""
    source_id = document["source_drive_id"]
    response = google_drive._request(
        "POST",
        f"{google_drive.FILES_URL}/{source_id}/copy",
        params={"supportsAllDrives": "true", "fields": "id,size,md5Checksum"},
        json={
            "name": document["file_name"],
            "parents": [settings.GOOGLE_DRIVE_FOLDER_ID],
            "appProperties": {**MARKER, SOURCE_PROPERTY: source_id},
        },
    )
    if response.status_code != 200:
        raise google_drive._to_error(response)
    return response.json()


def seed_files(db: Session, employees: list[tuple[int, list[dict]]]) -> int:
    """Trả về số file lỗi."""
    if not google_drive.is_configured():
        print("5. File đính kèm: BỎ QUA - máy này chưa cấu hình GOOGLE_* trong .env")
        return 0
    copied = _copied_files()
    jobs = [(employee_id, document) for employee_id, documents in employees for document in documents]

    def ensure(job: tuple[int, dict]) -> dict | google_drive.DriveError:
        document = job[1]
        try:
            return copied.get(document["source_drive_id"]) or _copy(document)
        except google_drive.DriveError as exc:
            return exc

    attached = failed = 0
    existing = {row[0] for row in db.query(EmployeeDocument.drive_file_id)}
    db.commit()  # không giữ kết nối DB trong lúc Drive sao chép
    with ThreadPoolExecutor(PARALLEL_COPIES) as pool:
        for index, ((employee_id, document), stored) in enumerate(zip(jobs, pool.map(ensure, jobs)), 1):
            if isinstance(stored, google_drive.DriveError):
                failed += 1
                print(f"   LỖI nhân viên id {employee_id}, file gốc {document['source_drive_id']}: {stored}")
            elif stored["id"] not in existing:
                service.add_document(
                    db, employee_id, document["doc_type"], document["file_name"], stored["id"], int(stored["size"])
                )
                attached += 1
            if index % 50 == 0:
                print(f"   ... {index}/{len(jobs)}", flush=True)
    print(f"5. File đính kèm: gắn {attached}, đã gắn sẵn {len(jobs) - attached - failed}, lỗi {failed}")
    return failed


def main() -> None:
    if not (DATA_DIR / "employees.json").exists():
        sys.exit("Thiếu seed_data/employees.json (không có trong git) - chép từ máy đã có file này.")
    db = SessionLocal()
    try:
        departments = seed_departments(db)
        positions = seed_positions(db)
        employees = seed_employees(db, departments, positions)
        seed_document_groups(db)
        failed = 0 if "--skip-files" in sys.argv else seed_files(db, employees)
    finally:
        db.close()
    if failed:
        sys.exit("Còn file lỗi - chạy lại script để làm tiếp phần thiếu.")


if __name__ == "__main__":
    main()
