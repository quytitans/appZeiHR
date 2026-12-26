from dataclasses import dataclass
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, selectinload

from app.common.dates import today_vn
from app.common import google_drive, images, system_log
from app.common.access import (
    ACCESS_ADMIN_ROLES,
    can_export_personnel,
    can_view_personnel_detail,
    can_view_personnel_files,
    is_access_admin,
    personnel_router_guard,
)
from app.common.deps import get_current_user, require_roles
from app.core.security import get_default_account_password, hash_password, password_policy_errors
from app.db.session import get_db
from app.models.personnel import Department, Employee, EmployeeDocument, EmployeeStatus, Position, PositionLevel
from app.models.system_log import LogLevel, LogSource
from app.models.user import Role, User
from app.modules.documents import files
from app.modules.personnel import attachments, export, importer, service
from app.modules.personnel.schemas import (
    AccountActiveIn,
    AdminSetPasswordIn,
    CreateAccountPayload,
    DefaultPasswordOut,
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    EmployeeCodePreviewOut,
    EmployeeCreate,
    EmployeeCreateResult,
    EmployeeDocumentType,
    EmployeeOptionOut,
    EmployeeOut,
    EmployeePageOut,
    EmployeeStatsOut,
    EmployeeImportColumns,
    EmployeeImportFiles,
    EmployeeImportFilesIn,
    EmployeeImportPreview,
    EmployeeImportResult,
    EmployeeImportRow,
    EmployeeUpdate,
    PersonnelPermissionsOut,
    PositionCreate,
    PositionOut,
    PositionUpdate,
)

# /employees* chặn theo phân quyền chức năng chính "personnel"; GET phòng ban/chức danh là tra cứu dùng chung
router = APIRouter(
    prefix="/personnel",
    tags=["personnel"],
    dependencies=[Depends(get_current_user), Depends(personnel_router_guard)],
)

MANAGE_ROLES = (Role.HR_ADMIN, Role.SYSTEM_ADMIN)
# Phòng ban / chức danh là cấu hình nền: chỉ admin thêm/sửa/xóa (ngay trong màn Hồ sơ nhân sự)
CONFIG_ROLES = ACCESS_ADMIN_ROLES


@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(db: Session = Depends(get_db)):
    return service.list_departments(db)


@router.post(
    "/departments",
    response_model=DepartmentOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def create_department(payload: DepartmentCreate, db: Session = Depends(get_db)):
    if service.department_code_exists(db, payload.code):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Mã phòng ban đã tồn tại")
    return service.create_department(db, payload)


@router.put(
    "/departments/{department_id}",
    response_model=DepartmentOut,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def update_department(department_id: int, payload: DepartmentUpdate, db: Session = Depends(get_db)):
    department = service.get_department(db, department_id)
    if not department:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng ban")
    if service.department_code_exists(db, payload.code, exclude_id=department_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Mã phòng ban đã tồn tại")
    return service.update_department(db, department, payload)


@router.delete(
    "/departments/{department_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def delete_department(department_id: int, db: Session = Depends(get_db)):
    department = service.get_department(db, department_id)
    if not department:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng ban")
    if service.department_in_use(db, department_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Không thể xóa: đang có nhân viên thuộc phòng ban này",
        )
    service.delete_department(db, department)


@router.get("/positions", response_model=list[PositionOut])
def list_positions(db: Session = Depends(get_db)):
    return service.list_positions(db)


@router.post(
    "/positions",
    response_model=PositionOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def create_position(payload: PositionCreate, db: Session = Depends(get_db)):
    return service.create_position(db, payload)


@router.put(
    "/positions/{position_id}",
    response_model=PositionOut,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def update_position(position_id: int, payload: PositionUpdate, db: Session = Depends(get_db)):
    position = service.get_position(db, position_id)
    if not position:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy chức danh")
    return service.update_position(db, position, payload)


@router.delete(
    "/positions/{position_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def delete_position(position_id: int, db: Session = Depends(get_db)):
    position = service.get_position(db, position_id)
    if not position:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy chức danh")
    if service.position_in_use(db, position_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Không thể xóa: đang có nhân viên giữ chức danh này",
        )
    service.delete_position(db, position)


# ---------- Phân quyền trong Hồ sơ nhân sự ----------
# Ai vào được /employees* đã qua personnel_router_guard (chức năng chính "personnel"). Bên trong còn 3
# quyền phụ cấu hình bằng nút Phân quyền trên trang: xem chi tiết (+ thông tin nhạy cảm), xem file
# đính kèm, xuất Excel - xem app/common/access.py. Ai cũng xem được hồ sơ / file của chính mình.

# Trường chỉ hiện với người có quyền xem chi tiết; người khác nhận null (danh sách vẫn đủ cột cơ bản)
SENSITIVE_FIELDS = (
    "email", "national_id", "id_issue_date", "id_issue_place", "date_of_birth", "gender",
    "permanent_address", "bank_account_number", "bank_name", "major", "termination_reason",
    "facebook_url", "probation_days",
    "probation_end_date", "probation_status", "probation_contract_status", "contract_signed_date",
    "contract_number", "contract_renewal_date", "last_salary_raise_date", "current_salary",
    "social_insurance_status", "social_insurance_start_date", "hs_national_id", "hs_resume",
    "hs_health_certificate", "hs_degree", "hs_birth_certificate", "hs_residence", "hs_job_application",
    "hs_extra",
)


@dataclass
class _Perms:
    detail: bool
    files: bool
    export: bool
    manage: bool
    admin: bool


def _perms(db: Session, user: User) -> _Perms:
    return _Perms(
        detail=can_view_personnel_detail(db, user),
        files=can_view_personnel_files(db, user),
        export=can_export_personnel(db, user),
        manage=user.role in MANAGE_ROLES,
        admin=is_access_admin(user),
    )


def _out(employee: Employee, perms: _Perms, user: User) -> EmployeeOut:
    result = EmployeeOut.model_validate(employee)
    own = employee.user_id == user.id
    update: dict = {}
    if not (perms.detail or own):
        update.update({field: None for field in SENSITIVE_FIELDS}, probation_overdue=False)
    if not perms.detail:
        update.update({field: None for field in service.INTERNAL_FIELDS})
    if not (perms.files or own):
        update.update(documents=[], contract_document=None)
    return result.model_copy(update=update) if update else result


def _get_or_404(db: Session, employee_id: int) -> Employee:
    employee = service.get_employee(db, employee_id)
    if not employee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy nhân viên")
    return employee


def _require(allowed: bool, detail: str = "Bạn không được phân quyền thực hiện thao tác này") -> None:
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


@router.get("/permissions", response_model=PersonnelPermissionsOut)
def my_personnel_permissions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    p = _perms(db, current_user)
    return PersonnelPermissionsOut(
        can_view_detail=p.detail, can_view_files=p.files, can_export=p.export, can_manage=p.manage, is_admin=p.admin
    )


# ---------- Danh sách, thống kê, xuất Excel ----------

SortField = Literal[
    "full_name", "employee_code", "position", "level", "phone", "department", "status", "document_count", "start_date"
]
# employed = đang làm việc + đang thử việc
StatusFilter = Literal["active", "probation", "terminated", "employed"]
Period = Literal["joined_month", "left_month"]


@router.get("/employees", response_model=EmployeePageOut)
def list_employees(
    search: str | None = Query(None, description="Từ khóa tìm theo mã NV/họ tên/email/CCCD"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sort_by: SortField = Query("full_name"),
    sort_dir: Literal["asc", "desc"] = Query("asc"),
    department_id: int | None = Query(None, description="Lọc theo phòng ban"),
    without_department: bool = Query(False, description="Chỉ nhân viên chưa có phòng ban"),
    position_id: int | None = Query(None, description="Lọc theo chức danh"),
    without_position: bool = Query(False, description="Chỉ nhân viên chưa có chức danh"),
    level: PositionLevel | None = Query(None, description="Lọc theo Zei Level của chức danh"),
    status_filter: StatusFilter | None = Query(None, alias="status", description="Lọc theo trạng thái"),
    period: Period | None = Query(None, description="Vào làm / nghỉ việc trong tháng này"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    items, total = service.list_employees(
        db, search, page, page_size, sort_by, sort_dir, department_id, without_department, status_filter, period,
        position_id, without_position, level,
    )
    perms = _perms(db, current_user)
    return EmployeePageOut(
        items=[_out(e, perms, current_user) for e in items], total=total, page=page, page_size=page_size
    )


@router.get("/employees/stats", response_model=EmployeeStatsOut)
def employee_stats(db: Session = Depends(get_db)):
    """Số liệu cho các thẻ thống kê nhanh đầu trang Hồ sơ nhân sự."""
    return EmployeeStatsOut(**service.employee_stats(db))


@router.get("/employees/export")
def export_employees(
    search: str | None = Query(None),
    sort_by: SortField = Query("full_name"),
    sort_dir: Literal["asc", "desc"] = Query("asc"),
    department_id: int | None = Query(None),
    without_department: bool = Query(False),
    position_id: int | None = Query(None),
    without_position: bool = Query(False),
    level: PositionLevel | None = Query(None),
    status_filter: StatusFilter | None = Query(None, alias="status"),
    period: Period | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Xuất Excel đúng bộ lọc + thứ tự đang xem (không phân trang). Cột nhạy cảm chỉ có khi người
    xuất có quyền xem chi tiết."""
    perms = _perms(db, current_user)
    _require(perms.export, "Bạn không được phân quyền xuất Excel danh sách nhân sự")
    query = service.filter_employees(
        service.employee_query(db), search, department_id, without_department, status_filter, period,
        position_id, without_position, level,
    )
    employees = service.sort_employees(query, sort_by, sort_dir).all()
    content = export.employees_to_xlsx(employees, include_sensitive=perms.detail)
    file_name = f"nhan-su-{today_vn():%Y%m%d}.xlsx"
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(file_name)}"},
    )


# ---------- Nhập từ file Excel (xem importer.py) ----------


def _read_import_file(file: UploadFile) -> bytes:
    """File chỉ nằm trong bộ nhớ, không lưu lại."""
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Chỉ nhận file Excel định dạng .xlsx"
        )
    content = file.file.read(importer.MAX_FILE_MB * 1024 * 1024 + 1)
    if len(content) > importer.MAX_FILE_MB * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=f"File vượt quá {importer.MAX_FILE_MB}MB"
        )
    return content


@router.post(
    "/employees/import/columns",
    response_model=EmployeeImportColumns,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def read_employee_import_columns(
    file: UploadFile = File(...),
    sheet: str | None = Query(None, description="Trang tính cần đọc, mặc định trang đầu tiên"),
):
    """Các cột trong file + cách ghép tự động với trường nhân sự."""
    return importer.read_columns(_read_import_file(file), sheet)


@router.post(
    "/employees/import/preview",
    response_model=EmployeeImportPreview,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def preview_employee_import(
    file: UploadFile = File(...),
    mapping: str = Form(..., description='JSON {trường: vị trí cột}, vd {"full_name": 3}'),
    sheet: str | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Đọc + kiểm tra từng dòng theo cách ghép cột đã chọn, không ghi gì."""
    columns = importer.parse_mapping(mapping)
    result = importer.preview(db, _read_import_file(file), sheet, columns, current_user.role in CONFIG_ROLES)
    if result.problems:
        # API vẫn trả 200 (lỗi nằm ở từng dòng) nên phải tự ghi nhật ký
        bad = sum(row.status == "error" for row in result.rows)
        system_log.record(
            LogLevel.WARNING,
            f"File “{file.filename}”: {bad}/{len(result.rows)} dòng lỗi, không nhập được. "
            + "; ".join(f"{p.message} ({len(p.row_numbers)} dòng)" for p in result.problems[:5]),
            source=LogSource.IMPORT,
            hint=importer.problems_hint(result.problems),
            details={
                "file": file.filename,
                "sheet": sheet,
                "total_rows": len(result.rows),
                "error_rows": bad,
                "problems": [p.model_dump() for p in result.problems[:200]],
            },
        )
    return result


@router.post(
    "/employees/import/row",
    response_model=EmployeeImportResult,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def import_employee_row(
    payload: EmployeeImportRow, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Thêm đúng 1 người (kèm tài khoản). Đã có người trùng SĐT / CCCD / họ tên + ngày sinh -> created=false, không ghi gì."""
    with service.identity_lock(db):
        return importer.import_row(db, payload, current_user.role in CONFIG_ROLES)


@router.post(
    "/employees/{employee_id}/import-files",
    response_model=EmployeeImportFiles,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def import_employee_files(
    employee_id: int,
    payload: EmployeeImportFilesIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Sao chép file từ các link Drive trong file nhập vào hồ sơ + điền Link hồ sơ nếu đang trống. Gọi lại được:
    file đã có thì bỏ qua, ô đã có giá trị thì giữ nguyên."""
    _require(_perms(db, current_user).files, "Bạn không được phân quyền xem file đính kèm nên không nhập file được")
    employee = _get_or_404(db, employee_id)
    if payload.records_url and not employee.records_url:
        employee.records_url = payload.records_url
    db.commit()
    if not payload.links:
        return EmployeeImportFiles(attached=0, existing=0, failed=[], skipped=[])
    try:
        with service.employee_files_lock(db, employee_id):
            result = attachments.import_files(db, employee_id, payload.links)
        if problems := len(result.failed) + len(result.skipped):
            system_log.record(
                LogLevel.WARNING,
                f"{employee.full_name} ({employee.employee_code}): {problems} file chưa lấy được từ Google Drive",
                source=LogSource.IMPORT,
                hint="Thường do link Drive chưa chia sẻ cho tài khoản của app, file đã bị xóa hoặc loại file không hỗ trợ.",
                details={"failed": result.failed, "skipped": result.skipped},
            )
        return result
    except google_drive.DriveError as exc:
        raise files.http_error(exc) from exc


# Phải khai báo TRƯỚC /employees/{employee_id}, nếu không "code-preview" bị parse thành id
@router.get(
    "/employees/code-preview",
    response_model=EmployeeCodePreviewOut,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def preview_employee_code(
    full_name: str = Query("", max_length=255), db: Session = Depends(get_db)
):
    """Mã nhân viên dự kiến cho form thêm mới. Chỉ để xem trước, không giữ chỗ - mã thật
    được chốt lúc POST /employees và có thể tăng số đuôi nếu có người tạo trước."""
    return EmployeeCodePreviewOut(employee_code=service.generate_employee_code(db, full_name))


@router.get("/employees/options", response_model=list[EmployeeOptionOut])
def list_employee_options(db: Session = Depends(get_db)):
    """Danh sách gọn (id, mã, tên) cho ô chọn Quản lý trực tiếp - bỏ người đã nghỉ việc.
    Đặt trước /employees/{employee_id} để "options" không bị hiểu là id."""
    return (
        db.query(Employee)
        .options(selectinload(Employee.user), selectinload(Employee.position))
        .filter(Employee.status != EmployeeStatus.TERMINATED)
        .order_by(Employee.full_name, Employee.id)
        .all()
    )


@router.get("/employees/{employee_id}", response_model=EmployeeOut)
def get_employee(employee_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    employee = _get_or_404(db, employee_id)
    perms = _perms(db, current_user)
    _require(perms.detail or employee.user_id == current_user.id, "Bạn không được phân quyền xem chi tiết hồ sơ")
    return _out(employee, perms, current_user)


def _assert_national_id_not_duplicate(
    db: Session, national_id: str | None, exclude_id: int | None = None
) -> None:
    if national_id and service.national_id_exists(db, national_id, exclude_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Số CCCD/CMND đã tồn tại"
        )


def _assert_phone_not_duplicate(db: Session, phone: str | None, exclude_id: int | None = None) -> None:
    if service.phone_exists(db, phone, exclude_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Số điện thoại đã tồn tại ở nhân viên khác")


def _assert_manager_valid(db: Session, manager_id: int | None, employee_id: int | None = None) -> None:
    """Quản lý trực tiếp phải là nhân sự có thật, không phải chính mình, và không tạo vòng
    (A quản lý B, B lại quản lý A) - luồng duyệt đơn đi ngược theo chuỗi quản lý này."""
    if manager_id is None:
        return
    if employee_id is not None and manager_id == employee_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể chọn chính nhân viên này làm quản lý trực tiếp")
    current = db.get(Employee, manager_id)
    if current is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quản lý trực tiếp không tồn tại")
    seen: set[int] = set()
    while current is not None and current.id not in seen:
        if employee_id is not None and current.id == employee_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể chọn người này: nhân viên đang là cấp trên (trực tiếp hoặc gián tiếp) của họ",
            )
        seen.add(current.id)
        current = db.get(Employee, current.manager_id) if current.manager_id else None


def _assert_department_position_exist(db: Session, payload: EmployeeCreate | EmployeeUpdate) -> None:
    """Danh sách trên form có thể đã cũ: phòng ban / chức danh vừa bị xóa thì báo rõ thay vì lỗi 500."""
    if payload.department_id is not None and db.get(Department, payload.department_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Phòng ban đã chọn không còn tồn tại")
    if payload.position_id is not None and db.get(Position, payload.position_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Chức danh đã chọn không còn tồn tại")


@router.post(
    "/employees",
    response_model=EmployeeCreateResult,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def create_employee(payload: EmployeeCreate, db: Session = Depends(get_db)):
    """employee_code KHÔNG nhận từ client - service.create_employee tự sinh mã từ họ tên
    ngay lúc tạo để tránh đụng độ giữa nhiều người dùng cùng thao tác. Luôn tạo kèm tài khoản
    đăng nhập (tài khoản = mã NV) - response.temp_password chỉ xuất hiện đúng lần này."""
    _assert_manager_valid(db, payload.manager_id)
    _assert_department_position_exist(db, payload)
    with service.identity_lock(db):
        _assert_national_id_not_duplicate(db, payload.national_id)
        _assert_phone_not_duplicate(db, payload.phone)
        employee, temp_password = service.create_employee(db, payload)
    result = EmployeeCreateResult.model_validate(employee)
    result.temp_password = temp_password
    return result


@router.put(
    "/employees/{employee_id}",
    response_model=EmployeeOut,
    # Sửa thông tin nhân sự: chỉ admin (HR vẫn thêm nhân viên, quản lý tài liệu, tạo tài khoản)
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def update_employee(
    employee_id: int,
    payload: EmployeeUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    employee = _get_or_404(db, employee_id)
    if "manager_id" in payload.model_fields_set:
        _assert_manager_valid(db, payload.manager_id, employee_id)
    _assert_department_position_exist(db, payload)

    fields = payload.model_fields_set
    with service.identity_lock(db):
        _assert_national_id_not_duplicate(db, payload.national_id, exclude_id=employee_id)
        # Chỉ chặn khi đổi SĐT: hồ sơ cũ lỡ trùng số vẫn sửa được các thông tin khác
        if "phone" in fields and service.normalize_phone(payload.phone) != service.normalize_phone(employee.phone):
            _assert_phone_not_duplicate(db, payload.phone, exclude_id=employee_id)

        # Nghỉ việc: tự khóa tài khoản (ngày nghỉ, lý do hiện không bắt buộc). Quay lại làm việc: xóa 2 trường này
        # (tài khoản KHÔNG tự mở lại - admin mở bằng nút Mở khóa sau khi xác nhận).
        new_status = payload.status if "status" in fields and payload.status else employee.status
        if new_status == EmployeeStatus.TERMINATED:
            if employee.user is not None and employee.user.id == current_user.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể chuyển chính mình sang nghỉ việc"
                )
            if employee.user is not None:
                employee.user.is_active = False
        else:
            payload = payload.model_copy(update={"termination_date": None, "termination_reason": None})
            payload.model_fields_set.update({"termination_date", "termination_reason"})
        return service.update_employee(db, employee, payload)


# ---------- Tài khoản đăng nhập của nhân viên (chỉ System Admin) ----------


def _employee_user(db: Session, employee_id: int) -> tuple[Employee, User]:
    employee = _get_or_404(db, employee_id)
    if employee.user is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nhân viên chưa có tài khoản đăng nhập")
    return employee, employee.user


@router.put(
    "/employees/{employee_id}/password",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def set_employee_password(employee_id: int, payload: AdminSetPasswordIn, db: Session = Depends(get_db)):
    """System Admin đặt mật khẩu mới cho tài khoản của nhân viên, không cần mật khẩu cũ
    (quên mật khẩu, bàn giao...). Cùng chính sách mật khẩu với tự đổi ở /auth/change-password."""
    _, user = _employee_user(db, employee_id)
    if payload.new_password != payload.confirm_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mật khẩu nhập lại không khớp")
    errors = password_policy_errors(payload.new_password)
    if errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu mới chưa đạt yêu cầu: " + ", ".join(errors) + ".",
        )
    user.hashed_password = hash_password(payload.new_password)
    user.must_change_password = payload.require_change
    db.commit()


@router.post(
    "/employees/{employee_id}/password/reset-default",
    response_model=DefaultPasswordOut,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def reset_employee_password(employee_id: int, db: Session = Depends(get_db)):
    """Đặt về mật khẩu mặc định và bắt đổi ở lần đăng nhập tới."""
    _, user = _employee_user(db, employee_id)
    password = get_default_account_password()
    user.hashed_password = hash_password(password)
    user.must_change_password = True
    db.commit()
    return DefaultPasswordOut(password=password)


@router.put(
    "/employees/{employee_id}/account/active",
    response_model=EmployeeOut,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def set_account_active(
    employee_id: int,
    payload: AccountActiveIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Khóa / mở khóa tài khoản đăng nhập. Khóa có hiệu lực ngay: mọi phiên đang đăng nhập bị đăng xuất."""
    employee, user = _employee_user(db, employee_id)
    if user.id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể khóa tài khoản của chính mình")
    if payload.is_active and employee.status == EmployeeStatus.TERMINATED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nhân viên đã nghỉ việc - đổi trạng thái làm việc trước khi mở khóa tài khoản",
        )
    user.is_active = payload.is_active
    db.commit()
    return _out(_get_or_404(db, employee_id), _perms(db, current_user), current_user)


@router.post(
    "/employees/{employee_id}/account",
    response_model=EmployeeCreateResult,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def create_employee_account(
    employee_id: int,
    payload: CreateAccountPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tạo tài khoản đăng nhập cho nhân viên đã có sẵn nhưng chưa được gắn account (vd nhân
    viên tạo trước khi tính năng tự-tạo-tài-khoản-lúc-thêm-mới có)."""
    employee = _get_or_404(db, employee_id)
    if employee.user_id is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Nhân viên đã có tài khoản")
    if service.username_exists(db, employee.employee_code):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Tài khoản {employee.employee_code} đã được dùng cho người khác",
        )
    temp_password = service.create_account_for_employee(db, employee, payload.role)
    # Qua _out: người tạo tài khoản (HR) có thể không có quyền xem lương, CCCD... của nhân viên
    out = _out(_get_or_404(db, employee_id), _perms(db, current_user), current_user)
    return EmployeeCreateResult(**out.model_dump(), temp_password=temp_password)


# ---------- File đính kèm (lưu riêng tư trên Google Drive, cùng nơi với Tài liệu văn bản ban hành) ----------


def _document_for(db: Session, employee_id: int, document_id: int, current_user: User) -> EmployeeDocument:
    """File đính kèm mà người dùng được xem: có quyền xem file, hoặc là file của chính mình.
    Không có quyền -> 404 như không tồn tại."""
    document = service.get_document(db, employee_id, document_id)
    if document is None or not (
        can_view_personnel_files(db, current_user) or document.employee.user_id == current_user.id
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy tài liệu")
    return document


@router.get("/employees/{employee_id}/documents/{document_id}/download")
def download_employee_document(
    employee_id: int, document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    document = _document_for(db, employee_id, document_id, current_user)
    drive_file_id, file_name = document.drive_file_id, document.file_name
    db.commit()  # không giữ kết nối DB trong lúc truyền file
    return files.download_response(drive_file_id, file_name)


@router.get("/employees/{employee_id}/documents/{document_id}/preview")
def preview_employee_document(
    employee_id: int, document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Xem trước giống Tài liệu văn bản ban hành: PDF/ảnh trả file gốc, Word/Excel/PowerPoint trả bản
    PDF do Drive chuyển đổi (lưu trên Drive, xóa cùng file gốc)."""
    _document_for(db, employee_id, document_id, current_user)
    return files.serve_preview(db, EmployeeDocument, document_id)


@router.post(
    "/employees/{employee_id}/documents",
    response_model=EmployeeOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def upload_document(
    employee_id: int,
    file: UploadFile = File(...),
    doc_type: EmployeeDocumentType = Query("employment_contract"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tải lên tài liệu (HĐ thử việc, HĐLĐ, cam kết/bảo mật, hồ sơ...) cho nhân viên - SRS 3.1.2.A/D. Cùng loại file
    và giới hạn dung lượng với Tài liệu văn bản ban hành. Luôn thêm mới, giữ nguyên các tài liệu đã có."""
    perms = _perms(db, current_user)
    _require(perms.files, "Bạn không được phân quyền xem file đính kèm nên không upload được")
    employee = _get_or_404(db, employee_id)
    file_name, mime_type = files.validate_upload(file)
    db.commit()  # không giữ kết nối DB trong lúc upload lên Drive
    stored = files.upload_to_drive(file, file_name, mime_type)
    try:
        service.add_document(db, employee.id, doc_type, file_name, stored.id, file.size)
    except Exception:
        db.rollback()
        files.discard_uploaded(stored.id)
        raise
    return _out(_get_or_404(db, employee_id), perms, current_user)


@router.delete(
    "/employees/{employee_id}/documents/{document_id}",
    response_model=EmployeeOut,
    dependencies=[Depends(require_roles(*MANAGE_ROLES))],
)
def delete_document(
    employee_id: int, document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Xóa hẳn file đính kèm: file gốc + bản PDF xem trước trên Drive, rồi bản ghi."""
    perms = _perms(db, current_user)
    _require(perms.files)
    document = _document_for(db, employee_id, document_id, current_user)
    try:
        service.delete_document(db, document)
    except google_drive.DriveError as exc:
        db.rollback()
        raise files.http_error(exc, "Không xóa được file trên Google Drive. Vui lòng thử lại.") from exc
    return _out(_get_or_404(db, employee_id), perms, current_user)


# ---------- Ảnh đại diện (nén rất nhỏ, lưu trên server - ngoại lệ duy nhất được duyệt) ----------


def avatar_response(avatar_file: str | None):
    """Trả ảnh đại diện; trình duyệt cache 1 ngày (URL có ?v=avatar_version nên đổi ảnh là thấy ngay)."""
    path = images.avatar_path(avatar_file) if avatar_file else None
    if path is None or not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chưa có ảnh đại diện")
    headers = {"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}
    return FileResponse(path, media_type="image/jpeg", headers=headers)


def replace_avatar(db: Session, employee: Employee, file: UploadFile | None) -> None:
    """Đổi (file != None) hoặc xóa ảnh đại diện. Ảnh cũ bị xóa khỏi server sau khi DB đã ghi xong."""
    new_file = images.save_avatar(employee.id, images.compress_avatar(file)) if file is not None else None
    old_file = employee.avatar_file
    employee.avatar_file = new_file
    try:
        db.commit()
    except Exception:
        db.rollback()
        if new_file:
            images.delete_avatar(new_file)
        raise
    if old_file:
        images.delete_avatar(old_file)


@router.get("/employees/{employee_id}/avatar")
def get_employee_avatar(employee_id: int, db: Session = Depends(get_db)):
    return avatar_response(_get_or_404(db, employee_id).avatar_file)


@router.put(
    "/employees/{employee_id}/avatar",
    response_model=EmployeeOut,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def upload_employee_avatar(
    employee_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    replace_avatar(db, _get_or_404(db, employee_id), file)
    return _out(_get_or_404(db, employee_id), _perms(db, current_user), current_user)


@router.delete(
    "/employees/{employee_id}/avatar",
    response_model=EmployeeOut,
    dependencies=[Depends(require_roles(*CONFIG_ROLES))],
)
def delete_employee_avatar(
    employee_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    replace_avatar(db, _get_or_404(db, employee_id), None)
    return _out(_get_or_404(db, employee_id), _perms(db, current_user), current_user)
