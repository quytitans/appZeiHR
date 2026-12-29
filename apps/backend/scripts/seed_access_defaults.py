"""Seed phân quyền MẶC ĐỊNH cho mọi chỗ có nút Phân quyền: chỉ System Admin (vốn luôn có quyền) + chức danh CEO.

Áp cho: mọi quyền theo mã (CONFIGURABLE_KEYS: chức năng chính trừ Tài liệu văn bản ban hành, và quyền phụ: upload /
Lưu trữ tài liệu, chi tiết / file / xuất Excel hồ sơ nhân sự, Lưu trữ đề thi) và mọi nhóm nghiệp vụ Tài liệu văn bản ban hành.
Từng tài liệu riêng lẻ không đụng tới: mặc định của tài liệu là "theo nhóm".
Bảng mặc định nằm ở DEFAULT_POSITION_TITLES (app/common/access.py) - nút "Reset về mặc định" dùng cùng bảng đó.

Chạy:
    docker compose exec backend python scripts/seed_access_defaults.py            # chỉ điền chỗ CHƯA cấu hình
    docker compose exec backend python scripts/seed_access_defaults.py --reset-all  # đưa TẤT CẢ về mặc định

- Mặc định (không cờ): chỉ đụng mục chưa có ai trong danh sách và chưa bị chặn -> không đè cấu hình admin đã
  đặt. scripts/seed.py tự gọi chế độ này khi khởi tạo DB mới (lúc tạo tài khoản admin lần đầu).
- --reset-all: GHI ĐÈ mọi cấu hình hiện có (kể cả "Chặn tất cả") về mặc định. Dùng khi chủ động muốn reset.
- DB chưa có chức danh CEO -> tự tạo (cấp duyệt CEO).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import delete, insert, select
from sqlalchemy.orm import Session

from app.common.access import CONFIGURABLE_KEYS, DEFAULT_POSITION_TITLES, DOCUMENT_GROUP_DEFAULT_KEY
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.access import (
    module_access_departments,
    module_access_levels,
    module_access_positions,
    module_access_users,
    module_blocks,
)
from app.models.document import DocumentGroup
from app.models.personnel import ApprovalLevel, Position, PositionLevel

ACCESS_TABLES = (
    module_access_positions,
    module_access_users,
    module_access_departments,
    module_access_levels,
    module_blocks,
)


def _default_positions(db: Session, key: str) -> list[Position]:
    """Chức danh mặc định của 1 khóa; chức danh chưa có trong DB thì tạo (CEO -> cấp duyệt CEO)."""
    positions = []
    for title in DEFAULT_POSITION_TITLES.get(key, ()):
        position = db.query(Position).filter(Position.title == title).order_by(Position.id).first()
        if position is None:
            is_ceo = title.upper() == "CEO"
            position = Position(
                title=title,
                level=PositionLevel.CEO if is_ceo else PositionLevel.STAFF,
                approval_level=ApprovalLevel.CEO if is_ceo else ApprovalLevel.STAFF,
            )
            db.add(position)
            db.flush()
            print(f"  Đã tạo chức danh '{title}'")
        positions.append(position)
    return positions


def _key_is_configured(db: Session, key: str) -> bool:
    return any(
        db.execute(select(table.c.module_key).where(table.c.module_key == key).limit(1)).first()
        for table in ACCESS_TABLES
    )


def apply_access_defaults(db: Session, reset_all: bool = False) -> tuple[int, int]:
    """Trả về (số quyền theo mã đã đặt, số nhóm đã đặt). Không commit - người gọi commit."""
    keys_done = 0
    for key in CONFIGURABLE_KEYS:
        if not reset_all and _key_is_configured(db, key):
            continue
        positions = _default_positions(db, key)
        for table in ACCESS_TABLES:
            db.execute(delete(table).where(table.c.module_key == key))
        if positions:
            db.execute(insert(module_access_positions), [{"module_key": key, "position_id": p.id} for p in positions])
        keys_done += 1

    groups_done = 0
    group_positions = _default_positions(db, DOCUMENT_GROUP_DEFAULT_KEY)
    for group in db.query(DocumentGroup).filter(DocumentGroup.purged_at.is_(None)):
        configured = group.is_blocked or group.is_restricted
        if not reset_all and configured:
            continue
        group.allowed_positions = list(group_positions)
        group.allowed_users = []
        group.allowed_departments = []
        group.allowed_levels = []
        group.is_blocked = False
        groups_done += 1
    return keys_done, groups_done


def main() -> None:
    reset_all = "--reset-all" in sys.argv
    db = SessionLocal()
    try:
        keys_done, groups_done = apply_access_defaults(db, reset_all=reset_all)
        db.commit()
        mode = "đưa TẤT CẢ về mặc định" if reset_all else "điền mặc định cho chỗ chưa cấu hình"
        print(f"Phân quyền ({mode}): {keys_done} chức năng / quyền phụ, {groups_done} nhóm tài liệu -> System Admin + CEO.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
