import re
import unicodedata
from contextlib import contextmanager
from datetime import date, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.common.dates import today_vn
from app.core.security import get_default_account_password, hash_password
from app.db.session import engine
from app.models.access import module_access_departments
from app.models.document import DocumentGroup, IssuedDocument
from app.models.personnel import (
    Department,
    Employee,
    EmployeeCodeRegistry,
    EmployeeDocument,
    EmployeeStatus,
    Position,
    PositionLevel,
    on_probation_clause,
    work_status_clause,
)
from app.models.user import Role, User
from app.modules.personnel.schemas import (
    DepartmentCreate,
    DepartmentUpdate,
    EmployeeDraft,
    EmployeeUpdate,
    PositionCreate,
    PositionUpdate,
    normalize_phone,
)

# Các field của EmployeeCreate/EmployeeUpdate KHÔNG map trực tiếp vào cột nào của Employee
# (role thuộc về User, không phải Employee) - phải loại trước khi Employee(**data).
_NON_EMPLOYEE_FIELDS = {"role"}

# Ghi chú nội bộ: chỉ người có quyền xem chi tiết hồ sơ thấy, kể cả chính nhân viên cũng không thấy
INTERNAL_FIELDS = ("notes", "records_note", "records_url")

# Dùng khi họ tên không còn chữ cái nào sau khi bỏ dấu/ký tự đặc biệt
EMPLOYEE_CODE_FALLBACK = "nv"

# Giá trị lọc trạng thái "đang làm việc + đang thử việc" (thẻ Tổng nhân sự)
EMPLOYED = "employed"

# Mỗi cột trên bảng Hồ sơ nhân sự sắp xếp được. "department", "position", "level" cần join thêm bảng (xem sort_employees),
# "document_count" đếm tài liệu đính kèm bằng subquery.
SORTABLE_FIELDS = {
    "full_name": Employee.full_name,
    "employee_code": Employee.employee_code,
    "position": Position.title,
    "level": Position.level,
    "phone": Employee.phone,
    "department": Department.name,
    # Đang làm việc -> đang thử việc -> đã nghỉ việc (trùng thứ tự chữ cái active, probation, terminated)
    "status": work_status_clause(),
    "document_count": select(func.count(EmployeeDocument.id))
    .where(EmployeeDocument.employee_id == Employee.id)
    .correlate(Employee)
    .scalar_subquery(),
    "start_date": Employee.start_date,
}


def list_departments(db: Session) -> list[Department]:
    return db.query(Department).order_by(Department.name).all()


def get_department(db: Session, department_id: int) -> Department | None:
    return db.get(Department, department_id)


def department_code_exists(db: Session, code: str, exclude_id: int | None = None) -> bool:
    query = db.query(Department).filter(Department.code == code)
    if exclude_id:
        query = query.filter(Department.id != exclude_id)
    return db.query(query.exists()).scalar()


def create_department(db: Session, payload: DepartmentCreate) -> Department:
    department = Department(**payload.model_dump())
    db.add(department)
    db.commit()
    db.refresh(department)
    return department


def update_department(db: Session, department: Department, payload: DepartmentUpdate) -> Department:
    for field, value in payload.model_dump().items():
        setattr(department, field, value)
    db.commit()
    db.refresh(department)
    return department


def department_in_use(db: Session, department_id: int) -> bool:
    query = db.query(Employee).filter(Employee.department_id == department_id)
    return db.query(query.exists()).scalar()


def department_access_usage(db: Session, department_id: int) -> list[str]:
    """Nơi đang phân quyền theo phòng ban này. Xóa phòng ban khi còn dùng có thể làm danh sách quyền thành trống
    (= tất cả mọi người xem được), nên phải bỏ chọn ở đó trước."""
    usage = []
    if db.scalar(
        select(func.count())
        .select_from(module_access_departments)
        .where(module_access_departments.c.department_id == department_id)
    ):
        usage.append("chức năng ở trang Quản lý phân quyền")
    for model, name, label in ((DocumentGroup, DocumentGroup.name, "nhóm"), (IssuedDocument, IssuedDocument.title, "tài liệu")):
        rows = db.query(name, model.deleted_at).filter(model.allowed_departments.any(Department.id == department_id))
        usage += [f'{label} "{title}"' + (" (trong Lưu trữ)" if deleted_at else "") for title, deleted_at in rows]
    return usage


def delete_department(db: Session, department: Department) -> None:
    db.delete(department)
    db.commit()


def list_positions(db: Session) -> list[Position]:
    return db.query(Position).order_by(Position.title).all()


def get_position(db: Session, position_id: int) -> Position | None:
    return db.get(Position, position_id)


def create_position(db: Session, payload: PositionCreate) -> Position:
    position = Position(**payload.model_dump())
    db.add(position)
    db.commit()
    db.refresh(position)
    return position


def update_position(db: Session, position: Position, payload: PositionUpdate) -> Position:
    # exclude_unset: trang mở từ trước khi có thêm trường (chưa tải lại) không ghi đè trường đó về mặc định
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(position, field, value)
    db.commit()
    db.refresh(position)
    return position


def position_in_use(db: Session, position_id: int) -> bool:
    query = db.query(Employee).filter(Employee.position_id == position_id)
    return db.query(query.exists()).scalar()


def delete_position(db: Session, position: Position) -> None:
    db.delete(position)
    db.commit()


def employee_query(db: Session):
    return db.query(Employee).options(
        selectinload(Employee.department),
        selectinload(Employee.position),
        selectinload(Employee.documents),
        selectinload(Employee.user),
        selectinload(Employee.manager),
    )


def month_range(today: date | None = None) -> tuple[date, date]:
    """(ngày đầu tháng này, ngày đầu tháng sau) - dùng cho thẻ thống kê "trong tháng"."""
    today = today or today_vn()
    start = today.replace(day=1)
    end = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    return start, end


def filter_employees(
    query,
    search: str | None = None,
    department_id: int | None = None,
    without_department: bool = False,
    status: str | None = None,
    period: str | None = None,
    position_id: int | None = None,
    without_position: bool = False,
    level: PositionLevel | None = None,
):
    """Bộ lọc dùng chung cho danh sách và xuất Excel - để file xuất đúng như đang xem.
    period: "joined_month" (vào làm trong tháng này)."""
    if search:
        pattern = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(Employee.employee_code).like(pattern),
                func.lower(Employee.full_name).like(pattern),
                func.lower(Employee.email).like(pattern),
                func.lower(Employee.national_id).like(pattern),
            )
        )
    if without_department:
        query = query.filter(Employee.department_id.is_(None))
    elif department_id is not None:
        query = query.filter(Employee.department_id == department_id)
    if without_position:
        query = query.filter(Employee.position_id.is_(None))
    elif position_id is not None:
        query = query.filter(Employee.position_id == position_id)
    if level is not None:
        query = query.filter(Employee.position.has(Position.level == level))
    if status is not None:
        if status == EMPLOYED:
            query = query.filter(Employee.status != EmployeeStatus.TERMINATED)
        else:
            query = query.filter(work_status_clause() == EmployeeStatus(status).value)
    if period == "joined_month":
        start, end = month_range()
        query = query.filter(Employee.start_date >= start, Employee.start_date < end)
    return query


def sort_employees(query, sort_by: str, sort_dir: str):
    if sort_by == "department":
        query = query.outerjoin(Department, Employee.department_id == Department.id)
    elif sort_by in ("position", "level"):
        query = query.outerjoin(Position, Employee.position_id == Position.id)
    column = SORTABLE_FIELDS.get(sort_by, Employee.full_name)
    # id làm tiêu chí phụ để thứ tự ổn định khi phân trang (nhiều dòng trùng giá trị sắp xếp)
    order = (column.desc(), Employee.id.desc()) if sort_dir == "desc" else (column.asc(), Employee.id.asc())
    return query.order_by(*order)


def employee_stats(db: Session) -> dict:
    start, end = month_range()
    status = work_status_clause().label("work_status")
    counts = dict(db.query(status, func.count(Employee.id)).group_by(status).all())
    active = counts.get(EmployeeStatus.ACTIVE.value, 0)
    probation = counts.get(EmployeeStatus.PROBATION.value, 0)
    overdue = (
        db.query(func.count(Employee.id))
        .filter(on_probation_clause(), Employee.probation_end_date < today_vn())
        .scalar()
    )
    joined = db.query(func.count(Employee.id)).filter(Employee.start_date >= start, Employee.start_date < end).scalar()
    return {
        # Nhân sự hiện có, không gồm người đã nghỉ việc
        "total": active + probation,
        "active": active,
        "probation": probation,
        "probation_overdue": overdue or 0,
        "joined_this_month": joined or 0,
        "terminated": counts.get(EmployeeStatus.TERMINATED.value, 0),
    }


def list_employees(
    db: Session,
    search: str | None,
    page: int,
    page_size: int,
    sort_by: str,
    sort_dir: str,
    department_id: int | None = None,
    without_department: bool = False,
    status: str | None = None,
    period: str | None = None,
    position_id: int | None = None,
    without_position: bool = False,
    level: PositionLevel | None = None,
) -> tuple[list[Employee], int]:
    """Tìm kiếm đa trường (mã NV, họ tên, email, CCCD), không phân biệt hoa/thường,
    khớp một phần chuỗi - SRS 3.1.2.C."""

    query = filter_employees(
        employee_query(db), search, department_id, without_department, status, period, position_id, without_position,
        level,
    )
    total = query.order_by(None).with_entities(func.count(Employee.id)).scalar() or 0
    items = sort_employees(query, sort_by, sort_dir).offset((page - 1) * page_size).limit(page_size).all()
    return items, total


def get_employee(db: Session, employee_id: int) -> Employee | None:
    return employee_query(db).filter(Employee.id == employee_id).first()


def employee_code_base(full_name: str) -> str:
    """'Đặng Văn Long' -> 'longdv': tên + chữ cái đầu của họ và đệm, không dấu, chữ thường.

    Bỏ mọi ký tự không phải a-z (kể cả chữ số) để phần số đuôi do
    generate_employee_code() thêm vào không bị nhập nhằng."""

    plain = unicodedata.normalize("NFD", full_name.replace("Đ", "D").replace("đ", "d"))
    plain = "".join(c for c in plain if unicodedata.category(c) != "Mn").lower()
    words = [w for w in (re.sub(r"[^a-z]", "", w) for w in plain.split()) if w]
    if not words:
        return EMPLOYEE_CODE_FALLBACK
    return words[-1] + "".join(w[0] for w in words[:-1])


def generate_employee_code(db: Session, full_name: str) -> str:
    """Sinh mã nhân viên: longdv, nếu đã từng cấp thì longdv1, longdv2...

    Tra trong EmployeeCodeRegistry (mọi mã từng cấp, kể cả của nhân viên đã nghỉ/bị xoá)
    chứ không chỉ bảng employees. Lấy số đuôi lớn nhất đã dùng + 1, không lấp chỗ trống."""

    base = employee_code_base(full_name)
    used_codes = (
        db.query(EmployeeCodeRegistry.code)
        .filter(EmployeeCodeRegistry.code.like(f"{base}%"))
        .all()
    )
    # Mã NV cũng là tài khoản đăng nhập -> tránh cả tài khoản hệ thống đặt tay trùng dạng
    used_codes += db.query(User.username).filter(User.username.like(f"{base}%")).all()
    max_suffix = -1
    for (code,) in used_codes:
        suffix = code[len(base) :]
        if suffix == "":
            max_suffix = max(max_suffix, 0)
        elif suffix.isdigit():
            max_suffix = max(max_suffix, int(suffix))

    return base if max_suffix < 0 else f"{base}{max_suffix + 1}"


def national_id_exists(db: Session, national_id: str, exclude_id: int | None = None) -> bool:
    query = db.query(Employee).filter(Employee.national_id == national_id)
    if exclude_id:
        query = query.filter(Employee.id != exclude_id)
    return db.query(query.exists()).scalar()


def phone_exists(db: Session, phone: str | None, exclude_id: int | None = None) -> bool:
    target = normalize_phone(phone)
    if target is None:
        return False
    query = db.query(Employee.phone).filter(Employee.phone.is_not(None))
    if exclude_id:
        query = query.filter(Employee.id != exclude_id)
    return any(normalize_phone(existing) == target for (existing,) in query)


@contextmanager
def _named_lock(db: Session, name: str, wait_seconds: int):
    """Khóa toàn hệ thống theo tên. Dùng kết nối riêng vì khóa của MySQL gắn với kết nối, mà Session trả kết nối về pool sau mỗi commit.

    Gọi khi `db` chưa có thay đổi nào chờ ghi: có khóa xong thì commit để mở transaction mới, nếu không
    (REPEATABLE READ) sẽ không thấy người mà phiên trước vừa thêm trong lúc mình chờ khóa."""
    with engine.connect() as connection:
        if connection.execute(text("SELECT GET_LOCK(:name, :wait)"), {"name": name, "wait": wait_seconds}).scalar() != 1:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Hệ thống đang bận, vui lòng thử lại"
            )
        try:
            db.commit()
            yield
        finally:
            connection.execute(text("SELECT RELEASE_LOCK(:name)"), {"name": name})


def identity_lock(db: Session):
    """Khóa quanh đoạn "kiểm tra trùng SĐT / CCCD rồi ghi" để 2 người thao tác cùng lúc không tạo ra bản ghi trùng."""
    return _named_lock(db, "employee_identity", 15)


def employee_files_lock(db: Session, employee_id: int):
    """Khóa khi sao chép file cho 1 người: gửi lại do rớt mạng trong lúc lần trước còn chạy không tạo file trùng."""
    return _named_lock(db, f"employee_files_{employee_id}", 60)


def username_exists(db: Session, username: str) -> bool:
    return db.query(db.query(User).filter(User.username == username).exists()).scalar()


def generate_temp_password() -> str:
    """Mật khẩu ban đầu của tài khoản mới = mật khẩu mặc định chung; tài khoản tạo kèm cờ
    must_change_password nên người dùng phải đổi ngay lần đăng nhập đầu."""
    return get_default_account_password()


MAX_EMPLOYEE_CODE_RETRIES = 5


def _normalize(employee: Employee) -> None:
    """Giữ dữ liệu nhất quán trước khi ghi: ngày hết thử việc = ngày nhận việc + số ngày thử việc (khi có đủ 2 ô);
    cột status không lưu PROBATION (tự tính)."""
    if employee.start_date is not None and employee.probation_days is not None:
        employee.probation_end_date = employee.start_date + timedelta(days=employee.probation_days)
    if employee.status == EmployeeStatus.PROBATION:
        employee.status = EmployeeStatus.ACTIVE


def create_employee(db: Session, payload: EmployeeDraft) -> tuple[Employee, str]:
    """Sinh employee_code và tạo nhân viên trong cùng 1 bước. Mã hiển thị trên form chỉ
    là bản xem trước (GET /employees/code-preview), mã thật được chốt ở đây. Nếu 2 request
    tạo cùng lúc tính ra trùng mã (đụng độ hiếm gặp), PK của EmployeeCodeRegistry sẽ chặn -
    retry sinh mã mới vài lần thay vì báo lỗi ngay.

    Luôn tạo kèm tài khoản đăng nhập (User) với username = mã nhân viên - trả về (employee, temp_password)."""

    data = payload.model_dump(exclude=_NON_EMPLOYEE_FIELDS)
    terminated = payload.status == EmployeeStatus.TERMINATED
    if not terminated:
        data.update(termination_date=None, termination_reason=None)
    last_error: IntegrityError | None = None

    for _ in range(MAX_EMPLOYEE_CODE_RETRIES):
        code = generate_employee_code(db, payload.full_name)
        # Đăng ký mã cùng transaction: PK của registry chặn đụng độ, rollback thì bỏ cả 2
        db.add(EmployeeCodeRegistry(code=code))
        employee = Employee(**data, employee_code=code)
        _normalize(employee)

        temp_password = generate_temp_password()
        employee.user = User(
            username=code,
            hashed_password=hash_password(temp_password),
            role=payload.role,
            is_active=not terminated,  # nhập hồ sơ người đã nghỉ việc: tài khoản tạo ra ở trạng thái khóa
            must_change_password=True,
        )

        db.add(employee)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            last_error = exc
            continue
        db.refresh(employee)
        return get_employee(db, employee.id), temp_password  # type: ignore[return-value]

    raise last_error or RuntimeError("Không thể sinh mã nhân viên duy nhất")


def update_employee(db: Session, employee: Employee, payload: EmployeeUpdate) -> Employee:
    # exclude_unset: chỉ ghi trường client gửi lên, trường không gửi giữ nguyên (sửa trên dòng chỉ gửi vài cột)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(employee, field, value)
    _normalize(employee)
    db.commit()
    db.refresh(employee)
    return get_employee(db, employee.id)  # type: ignore[return-value]


def create_account_for_employee(db: Session, employee: Employee, role: Role) -> str:
    """Tạo tài khoản đăng nhập cho nhân viên đã tồn tại nhưng chưa có (vd tạo trước khi
    tính năng tự-tạo-tài-khoản-lúc-thêm-mới có). Trả về mật khẩu tạm (plaintext, 1 lần)."""

    temp_password = generate_temp_password()
    user = User(
        username=employee.employee_code,
        hashed_password=hash_password(temp_password),
        role=role,
        is_active=employee.status != EmployeeStatus.TERMINATED,
        must_change_password=True,
    )
    employee.user = user
    db.add(user)
    db.commit()
    db.refresh(employee)
    return temp_password


def add_document(
    db: Session, employee_id: int, doc_type: str, file_name: str, drive_file_id: str, file_size: int | None
) -> EmployeeDocument:
    """Thêm tài liệu đính kèm hồ sơ (hợp đồng, phụ lục, tài liệu khác) đã upload lên Google Drive.
    Luôn thêm mới, không ghi đè - gỡ file sai bằng delete_document()."""

    document = EmployeeDocument(
        employee_id=employee_id,
        doc_type=doc_type,
        file_name=file_name,
        file_url="",
        drive_file_id=drive_file_id,
        file_size=file_size,
    )
    db.add(document)
    db.commit()
    db.refresh(document)
    return document


def get_document(db: Session, employee_id: int, document_id: int) -> EmployeeDocument | None:
    return (
        db.query(EmployeeDocument)
        .filter(EmployeeDocument.id == document_id, EmployeeDocument.employee_id == employee_id)
        .first()
    )


def delete_document(db: Session, document: EmployeeDocument) -> None:
    """Xóa hẳn tài liệu: file trên Drive (cả bản PDF xem trước), rồi bản ghi DB. Bản ghi cũ không có file
    trên Drive thì chỉ xóa bản ghi. Raise DriveError nếu Drive không xóa được - giữ bản ghi để xóa lại sau."""
    from app.modules.documents import files

    files.delete_stored(document.drive_file_id, document.preview_drive_file_id)
    db.delete(document)
    db.commit()
