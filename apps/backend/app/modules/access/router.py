from fastapi import APIRouter, Depends, HTTPException, status
from typing import NamedTuple

from sqlalchemy import delete, func, insert, or_
from sqlalchemy.orm import Session

from app.common.access import (
    ACCESS_ADMIN_ROLES,
    CONFIGURABLE_KEYS,
    DOCUMENT_GROUP_DEFAULT_KEY,
    MANAGED_MODULE_KEYS,
    MODULE_KEYS,
    OPEN_MODULE_KEYS,
    AccessLists,
    default_positions,
    get_all_module_access,
    get_blocked_modules,
    get_module_access,
    is_module_blocked,
    module_granted,
    module_visible,
)
from app.common.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.access import (
    module_access_departments,
    module_access_levels,
    module_access_positions,
    module_access_users,
    module_blocks,
)
from app.models.document import DocumentGroup, IssuedDocument, document_restricted_clause
from app.models.personnel import Department, Employee, Position, PositionLevel
from app.models.user import User
from app.modules.access.schemas import (
    AccessAccountOption,
    AccessDepartmentOption,
    AccessOptions,
    AccessOverviewOut,
    AccessPositionOption,
    AccessRule,
    OverviewAccount,
    OverviewDocumentItem,
    OverviewGroupItem,
    OverviewKeyItem,
    OverviewRule,
    VisibleModuleOut,
)

router = APIRouter(prefix="/access", tags=["access"], dependencies=[Depends(get_current_user)])

admin_only = [Depends(require_roles(*ACCESS_ADMIN_ROLES))]


class AccessTargets(NamedTuple):
    """Kết quả validate_access_rule: object thật để gán vào relationship."""

    positions: list[Position]
    users: list[User]
    departments: list[Department]
    levels: list[PositionLevel]

    def assign_to(self, target, add: bool = False) -> None:
        """Ghi vào nhóm / tài liệu. add=True: thêm vào danh sách cũ thay vì ghi đè."""
        for field, items in zip(("allowed_positions", "allowed_users", "allowed_departments", "allowed_levels"), self):
            old = getattr(target, field) if add else []
            setattr(target, field, list({getattr(item, "id", item): item for item in [*old, *items]}.values()))


def _sorted_levels(levels) -> list[PositionLevel]:
    """Bỏ trùng, xếp từ thấp đến cao."""
    return [level for level in PositionLevel if level in levels]


def validate_access_rule(db: Session, payload: AccessRule) -> AccessTargets:
    """Kiểm tra id phòng ban/chức danh/tài khoản tồn tại; trả về object để gán vào relationship."""

    def load(model, ids: list[int], label: str) -> list:
        found = db.query(model).filter(model.id.in_(set(ids))).all() if ids else []
        if len(found) != len(set(ids)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail=f"{label} không còn tồn tại, hãy tải lại trang"
            )
        return found

    return AccessTargets(
        load(Position, payload.position_ids, "Chức danh"),
        load(User, payload.user_ids, "Tài khoản"),
        load(Department, payload.department_ids, "Phòng ban"),
        _sorted_levels(payload.levels),
    )


def rule_out(lists: AccessLists, is_blocked: bool = False) -> AccessRule:
    return AccessRule(
        position_ids=sorted(lists.position_ids),
        user_ids=sorted(lists.user_ids),
        department_ids=sorted(lists.department_ids),
        levels=_sorted_levels(lists.levels),
        is_blocked=is_blocked,
    )


@router.get("/options", response_model=AccessOptions, dependencies=admin_only)
def get_access_options(db: Session = Depends(get_db)):
    """Danh sách phòng ban, chức danh và tài khoản đang hoạt động để chọn trong popup phân quyền."""
    return build_access_options(db)


def _department_options(db: Session) -> list[AccessDepartmentOption]:
    return [AccessDepartmentOption(id=d.id, name=d.name) for d in db.query(Department).order_by(Department.name)]


def build_access_options(db: Session) -> AccessOptions:
    """Dùng lại ở chỗ khác cho phép người không phải admin phân quyền (vd người upload tài liệu)."""
    positions = db.query(Position).order_by(Position.title).all()
    rows = (
        db.query(User, Employee.full_name, Position.title, Position.level, Employee.position_id, Employee.department_id)
        .outerjoin(Employee, Employee.user_id == User.id)
        .outerjoin(Position, Position.id == Employee.position_id)
        # Admin luôn có mọi quyền nên không hiện trong danh sách để chọn (user chốt)
        .filter(User.is_active.is_(True), User.role.not_in(ACCESS_ADMIN_ROLES))
        .order_by(func.coalesce(Employee.full_name, User.username))
        .all()
    )
    return AccessOptions(
        departments=_department_options(db),
        positions=[AccessPositionOption(id=p.id, title=p.title, level=p.level) for p in positions],
        accounts=[
            AccessAccountOption(
                id=u.id,
                username=u.username,
                full_name=name,
                position_title=title,
                position_id=position_id,
                position_level=level,
                department_id=department_id,
            )
            for u, name, title, level, position_id, department_id in rows
        ],
    )


# ---------- Trang "Quản lý phân quyền" (tổng hợp mọi chỗ có nút Phân quyền) ----------
# Chỉ ĐỌC hiện trạng từ DB. Sửa thì giao diện gọi lại đúng API ghi của từng chỗ (PUT /access/modules/{key},
# PUT /documents/groups/{id}/access, PUT /documents/{id}/access, khóa/mở khóa) -> 1 nguồn dữ liệu duy nhất,
# trang tổng hợp và từng trang lẻ không thể lệch nhau.


def _overview_rule(lists: AccessLists, is_blocked: bool, default_ids: list[int]) -> OverviewRule:
    return OverviewRule(
        **rule_out(lists, is_blocked).model_dump(),
        is_default=not is_blocked and lists == AccessLists.empty()._replace(position_ids=set(default_ids)),
    )


def _user_label(user: User | None) -> str | None:
    if user is None:
        return None
    return user.employee.full_name if user.employee else user.username


@router.get("/overview", response_model=AccessOverviewOut, dependencies=admin_only)
def get_access_overview(db: Session = Depends(get_db)):
    access = get_all_module_access(db)  # gồm cả quyền phụ có dữ liệu (cùng bảng module_access_*)
    blocked = get_blocked_modules(db)
    modules = [
        OverviewKeyItem(
            key=key,
            rule=_overview_rule(
                access.get(key, AccessLists.empty()),
                key in blocked,
                [p.id for p in default_positions(db, key)],
            ),
        )
        for key in CONFIGURABLE_KEYS
    ]

    group_default = [p.id for p in default_positions(db, DOCUMENT_GROUP_DEFAULT_KEY)]
    counts = dict(
        db.query(IssuedDocument.group_id, func.count(IssuedDocument.id))
        .filter(IssuedDocument.deleted_at.is_(None))
        .group_by(IssuedDocument.group_id)
        .all()
    )
    groups = [
        OverviewGroupItem(
            id=g.id,
            name=g.name,
            document_count=counts.get(g.id, 0),
            rule=_overview_rule(AccessLists.of(g), g.is_blocked, group_default),
        )
        for g in db.query(DocumentGroup)
        .filter(DocumentGroup.deleted_at.is_(None))
        .order_by(DocumentGroup.sort_order, DocumentGroup.id)
    ]

    documents = [
        OverviewDocumentItem(
            id=d.id,
            title=d.title,
            group_id=d.group_id,
            group_name=d.group.name if d.group else None,
            position_ids=sorted(p.id for p in d.allowed_positions),
            user_ids=sorted(u.id for u in d.allowed_users),
            department_ids=sorted(x.id for x in d.allowed_departments),
            levels=_sorted_levels(d.allowed_levels),
            is_locked=d.locked_at is not None,
            lock_reason=d.lock_reason,
            locked_by_name=_user_label(d.locked_by),
            uploaded_by_name=_user_label(d.uploaded_by),
        )
        for d in db.query(IssuedDocument)
        .outerjoin(DocumentGroup, DocumentGroup.id == IssuedDocument.group_id)
        .filter(
            IssuedDocument.deleted_at.is_(None),
            DocumentGroup.deleted_at.is_(None),
            or_(IssuedDocument.locked_at.is_not(None), document_restricted_clause()),
        )
        .order_by(DocumentGroup.sort_order, IssuedDocument.title)
    ]

    accounts = (
        db.query(User, Employee.full_name)
        .outerjoin(Employee, Employee.user_id == User.id)
        .order_by(func.coalesce(Employee.full_name, User.username))
        .all()
    )
    return AccessOverviewOut(
        modules=modules,
        groups=groups,
        documents=documents,
        departments=_department_options(db),
        positions=[AccessPositionOption(id=p.id, title=p.title, level=p.level) for p in db.query(Position).order_by(Position.title)],
        accounts=[
            OverviewAccount(id=u.id, label=name or u.username, username=u.username, is_active=u.is_active)
            for u, name in accounts
        ],
    )


# ---------- Chức năng chính ở trang chủ ----------


@router.get("/modules", response_model=list[VisibleModuleOut])
def list_visible_modules(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Các chức năng chính người dùng hiện tại được xem (admin: tất cả, kèm cờ đang giới hạn/chặn)."""
    access = get_all_module_access(db)
    blocked = get_blocked_modules(db)
    return [
        VisibleModuleOut(
            key=key,
            is_restricted=key not in OPEN_MODULE_KEYS and not lists.nobody_selected,
            is_blocked=key not in OPEN_MODULE_KEYS and key in blocked,
            can_manage=key in MANAGED_MODULE_KEYS and module_granted(current_user, key, lists, key in blocked),
        )
        for key, lists in access.items()
        if key in MODULE_KEYS and module_visible(current_user, key, lists, key in blocked)
    ]


def _check_module_key(module_key: str) -> None:
    if module_key not in CONFIGURABLE_KEYS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy chức năng")


@router.get("/modules/{module_key}", response_model=AccessRule, dependencies=admin_only)
def get_module_access_rule(module_key: str, db: Session = Depends(get_db)):
    _check_module_key(module_key)
    return rule_out(get_module_access(db, module_key), is_module_blocked(db, module_key))


@router.get("/modules/{module_key}/default", response_model=AccessRule, dependencies=admin_only)
def get_module_access_default(module_key: str, db: Session = Depends(get_db)):
    """Giá trị nút "Reset về mặc định" lưu vào (vd upload tài liệu: chức danh CEO)."""
    _check_module_key(module_key)
    return AccessRule(position_ids=[p.id for p in default_positions(db, module_key)])


@router.put("/modules/{module_key}", response_model=AccessRule, dependencies=admin_only)
def update_module_access_rule(module_key: str, payload: AccessRule, db: Session = Depends(get_db)):
    """Ghi đè phân quyền. Reset về mặc định = gửi đúng giá trị của GET /modules/{key}/default."""
    _check_module_key(module_key)
    targets = validate_access_rule(db, payload)

    for table, column, items in (
        (module_access_positions, "position_id", targets.positions),
        (module_access_users, "user_id", targets.users),
        (module_access_departments, "department_id", targets.departments),
        (module_access_levels, "level", targets.levels),
    ):
        db.execute(delete(table).where(table.c.module_key == module_key))
        if items:
            db.execute(insert(table), [{"module_key": module_key, column: getattr(item, "id", item)} for item in items])

    db.execute(delete(module_blocks).where(module_blocks.c.module_key == module_key))
    if payload.is_blocked:
        db.execute(insert(module_blocks).values(module_key=module_key))

    db.commit()
    return rule_out(get_module_access(db, module_key), payload.is_blocked)
