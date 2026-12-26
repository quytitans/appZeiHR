"""Áp dụng bảng quy đổi user đã duyệt (seed_data/positions.json): cấp duyệt của chức danh, Zei Level của nhân viên.

- Cấp duyệt: chỉ sửa chức danh đã có, GHI ĐÈ phần admin đã sửa trên web. Không thêm / xóa / đổi tên chức danh.
- Zei Level: chỉ điền cho nhân viên CHƯA có, không đụng tới level đã chọn trên web.
Mặc định chỉ chạy thử, thêm --apply mới ghi:

    docker exec <container backend> python scripts/seed_position_levels.py [--apply]
"""

import json
import os
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.personnel import ApprovalLevel, Employee, Position, PositionLevel
from app.modules.personnel.importer import _key

POSITIONS_FILE = ROOT / "seed_data" / "positions.json"


def _rows() -> list[dict]:
    return json.loads(POSITIONS_FILE.read_text(encoding="utf-8"))


def position_config() -> dict[str, dict]:
    """{khóa tên chức danh: {approval_level}}"""
    return {_key(row["title"]): {"approval_level": ApprovalLevel(row["approval_level"])} for row in _rows()}


@lru_cache
def position_levels() -> dict[str, PositionLevel]:
    """{khóa tên chức danh: Zei Level của người giữ chức danh đó}"""
    return {_key(row["title"]): PositionLevel(row["level"]) for row in _rows()}


def main() -> None:
    apply = "--apply" in sys.argv
    config, levels = position_config(), position_levels()
    db = SessionLocal()
    try:
        changed = filled = 0
        positions = db.query(Position).order_by(Position.title).all()
        unknown = [p.title for p in positions if _key(p.title) not in config]
        for position in positions:
            values = config.get(_key(position.title))
            if values and position.approval_level != values["approval_level"]:
                position.approval_level = values["approval_level"]
                changed += 1
        for employee in db.query(Employee).filter(Employee.level.is_(None), Employee.position_id.is_not(None)):
            if level := levels.get(_key(employee.position.title)):
                employee.level = level
                filled += 1
        print(f"{'GHI VÀO DB' if apply else 'CHẠY THỬ (không ghi)'}: đổi cấp duyệt {changed}/{len(positions)} chức danh, "
              f"điền Zei Level cho {filled} nhân viên")
        if unknown:
            print(f"Không có trong bảng quy đổi, giữ nguyên: {', '.join(unknown)}")
        if apply:
            db.commit()
    finally:
        db.rollback()
        db.close()


if __name__ == "__main__":
    main()
