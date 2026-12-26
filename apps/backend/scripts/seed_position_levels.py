"""Gán Level + Cấp duyệt cho chức danh theo bảng quy đổi user đã duyệt (seed_data/positions.json).

Level của nhân viên lấy theo chức danh nên không phải cập nhật từng người. Chỉ sửa chức danh đã có, không thêm / xóa / đổi tên.
Chạy lại sẽ GHI ĐÈ level, cấp duyệt admin đã sửa trên web về đúng file. Mặc định chỉ chạy thử, thêm --apply mới ghi:

    docker exec <container backend> python scripts/seed_position_levels.py [--apply]
"""

import json
import os
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.personnel import ApprovalLevel, Employee, EmployeeStatus, Position, PositionLevel
from app.modules.personnel.importer import _key

POSITIONS_FILE = ROOT / "seed_data" / "positions.json"


def position_config() -> dict[str, dict]:
    """{khóa tên chức danh: {level, approval_level}}"""
    rows = json.loads(POSITIONS_FILE.read_text(encoding="utf-8"))
    return {
        _key(row["title"]): {
            "level": PositionLevel(row["level"]),
            "approval_level": ApprovalLevel(row["approval_level"]),
        }
        for row in rows
    }


def main() -> None:
    apply = "--apply" in sys.argv
    config = position_config()
    db = SessionLocal()
    try:
        changed = 0
        unknown = []
        positions = db.query(Position).order_by(Position.title).all()
        for position in positions:
            values = config.get(_key(position.title))
            if values is None:
                unknown.append(position.title)
                continue
            if (position.level, position.approval_level) != (values["level"], values["approval_level"]):
                position.level, position.approval_level = values["level"], values["approval_level"]
                changed += 1
        db.flush()
        print(f"{'GHI VÀO DB' if apply else 'CHẠY THỬ (không ghi)'}: {len(positions)} chức danh, đổi {changed}")
        print("Chức danh theo level:", dict(Counter(p.level.value for p in positions)))
        people = db.query(Position.level).join(Employee, Employee.position_id == Position.id)
        print("Nhân sự theo level:", dict(Counter(level.value for (level,) in people)))
        working = people.filter(Employee.status != EmployeeStatus.TERMINATED)
        print("Trong đó chưa nghỉ việc:", dict(Counter(level.value for (level,) in working)))
        print("Cấp duyệt:", dict(Counter(p.approval_level.value for p in positions)))
        if unknown:
            print(f"Không có trong bảng quy đổi, giữ nguyên: {', '.join(unknown)}")
        if apply:
            db.commit()
    finally:
        db.rollback()
        db.close()


if __name__ == "__main__":
    main()
