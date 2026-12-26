from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, exists, func, insert, or_
from sqlalchemy.orm import Session

from app.common.access import (
    ACCESS_ADMIN_ROLES,
    CONFIGURABLE_KEYS,
    DOCUMENT_GROUP_DEFAULT_KEY,
    MANAGED_MODULE_KEYS,
    MODULE_KEYS,
    OPEN_MODULE_KEYS,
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
from app.models.access import module_access_positions, module_access_users, module_blocks
from app.models.document import DocumentGroup, IssuedDocument, issued_document_positions, issued_document_users
from app.models.personnel import Employee, Position
from app.models.user import User
from app.modules.access.schemas import (
    AccessAccountOption,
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


def validate_access_rule(db: Session, payload: AccessRule) -> tuple[list[Position], list[User]]:
    """Kiểm tra id chức danh/tài khoản tồn tại; trả về object để gán vào relationship."""
    position_ids = set(payload.position_ids)
    user_ids = set(payload.user_ids)
    positions = db.query(Position).filter(Position.id.in_(position_ids)).all() if position_ids else []
    users = db.query(User).filter(User.id.in_(user_ids)).all() if user_ids else []
    if len(positions) != len(position_ids) or len(users) != len(user_ids):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Chức danh hoặc tài khoản không tồn tại")
    return positions, users


@router.get("/options", response_model=AccessOptions, dependencies=admin_only)
def get_access_options(db: Session = Depends(get_db)):
    """Danh sách chức danh và tài khoản đang hoạt động để chọn trong popup phân quyền."""
    return build_access_options(db)


def build_access_options(db: Session) -> AccessOptions:
    """Dùng lại ở chỗ khác cho phép người không phải admin phân quyền (vd người upload tài liệu)."""
    positions = db.query(Position).order_by(Position.title).all()
    rows = (
        db.query(User, Employee.full_name, Position.title)
        .outerjoin(Employee, Employee.user_id == User.id)
        .outerjoin(Position, Position.id == Employee.position_id)
        .filter(User.is_active.is_(True))
        .order_by(func.coalesce(Employee.full_name, User.username))
        .all()
    )
    return AccessOptions(
        positions=[AccessPositionOption(id=p.id, title=p.title) for p in positions],
        accounts=[
            AccessAccountOption(id=u.id, username=u.username, full_name=name, position_title=title)
            for u, name, title in rows
        ],
    )


# ---------- Trang "Quản lý phân quyền" (tổng hợp mọi chỗ có nút Phân quyền) ----------
# Chỉ ĐỌC hiện trạng từ DB. Sửa thì giao diện gọi lại đúng API ghi của từng chỗ (PUT /access/modules/{key},
# PUT /documents/groups/{id}/access, PUT /documents/{id}/access, khóa/mở khóa) -> 1 nguồn dữ liệu duy nhất,
# trang tổng hợp và từng trang lẻ không thể lệch nhau.


def _overview_rule(position_ids, user_ids, is_blocked: bool, default_ids: list[int]) -> OverviewRule:
    position_ids, user_ids = sorted(position_ids), sorted(user_ids)
    return OverviewRule(
        position_ids=position_ids,
        user_ids=user_ids,
        is_blocked=is_blocked,
        is_default=not is_blocked and not user_ids and position_ids == sorted(default_ids),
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
                *access.get(key, (set(), set())), key in blocked, [p.id for p in default_positions(db, key)]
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
            rule=_overview_rule(
                (p.id for p in g.allowed_positions), (u.id for u in g.allowed_users), g.is_blocked, group_default
            ),
        )
        for g in db.query(DocumentGroup)
        .filter(DocumentGroup.deleted_at.is_(None))
        .order_by(DocumentGroup.sort_order, DocumentGroup.id)
    ]

    has_rule = or_(
        exists().where(issued_document_positions.c.document_id == IssuedDocument.id),
        exists().where(issued_document_users.c.document_id == IssuedDocument.id),
    )
    documents = [
        OverviewDocumentItem(
            id=d.id,
            title=d.title,
            group_id=d.group_id,
            group_name=d.group.name if d.group else None,
            position_ids=sorted(p.id for p in d.allowed_positions),
            user_ids=sorted(u.id for u in d.allowed_users),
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
            or_(IssuedDocument.locked_at.is_not(None), has_rule),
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
        positions=[AccessPositionOption(id=p.id, title=p.title) for p in db.query(Position).order_by(Position.title)],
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
            is_restricted=key not in OPEN_MODULE_KEYS and bool(pos or usr),
            is_blocked=key not in OPEN_MODULE_KEYS and key in blocked,
            can_manage=key in MANAGED_MODULE_KEYS and module_granted(current_user, key, pos, usr, key in blocked),
        )
        for key, (pos, usr) in access.items()
        if key in MODULE_KEYS and module_visible(current_user, key, pos, usr, key in blocked)
    ]


def _check_module_key(module_key: str) -> None:
    if module_key not in CONFIGURABLE_KEYS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy chức năng")


@router.get("/modules/{module_key}", response_model=AccessRule, dependencies=admin_only)
def get_module_access_rule(module_key: str, db: Session = Depends(get_db)):
    _check_module_key(module_key)
    position_ids, user_ids = get_module_access(db, module_key)
    return AccessRule(position_ids=position_ids, user_ids=user_ids, is_blocked=is_module_blocked(db, module_key))


@router.get("/modules/{module_key}/default", response_model=AccessRule, dependencies=admin_only)
def get_module_access_default(module_key: str, db: Session = Depends(get_db)):
    """Giá trị nút "Reset về mặc định" lưu vào (vd upload tài liệu: chức danh CEO)."""
    _check_module_key(module_key)
    return AccessRule(position_ids=[p.id for p in default_positions(db, module_key)], user_ids=[])


@router.put("/modules/{module_key}", response_model=AccessRule, dependencies=admin_only)
def update_module_access_rule(module_key: str, payload: AccessRule, db: Session = Depends(get_db)):
    """Ghi đè phân quyền. Reset về mặc định = gửi đúng giá trị của GET /modules/{key}/default."""
    _check_module_key(module_key)
    positions, users = validate_access_rule(db, payload)

    db.execute(delete(module_access_positions).where(module_access_positions.c.module_key == module_key))
    db.execute(delete(module_access_users).where(module_access_users.c.module_key == module_key))
    if positions:
        db.execute(
            insert(module_access_positions),
            [{"module_key": module_key, "position_id": p.id} for p in positions],
        )
    if users:
        db.execute(insert(module_access_users), [{"module_key": module_key, "user_id": u.id} for u in users])

    db.execute(delete(module_blocks).where(module_blocks.c.module_key == module_key))
    if payload.is_blocked:
        db.execute(insert(module_blocks).values(module_key=module_key))

    db.commit()
    return AccessRule(
        position_ids=[p.id for p in positions], user_ids=[u.id for u in users], is_blocked=payload.is_blocked
    )
