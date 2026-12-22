"""Điền dung lượng file (issued_documents.file_size) cho tài liệu upload trước khi có cột này.

Chạy 1 lần sau khi nâng cấp (an toàn khi chạy lại - chỉ xử lý dòng còn trống):
    docker compose exec backend python scripts/backfill_document_sizes.py
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.common import google_drive
from app.core.config import settings
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.document import IssuedDocument


def main() -> None:
    db = SessionLocal()
    try:
        documents = db.query(IssuedDocument).filter(IssuedDocument.file_size.is_(None)).all()
        filled, failed = 0, 0
        for doc in documents:
            try:
                if doc.drive_file_id:
                    doc.file_size = google_drive.get_size(doc.drive_file_id)
                elif doc.file_url.startswith("/files/"):
                    path = Path(settings.UPLOAD_DIR) / doc.file_url.removeprefix("/files/")
                    doc.file_size = path.stat().st_size if path.is_file() else None
            except google_drive.DriveError as exc:
                failed += 1
                print(f"  Lỗi #{doc.id} {doc.file_name}: {exc}")
                continue
            # Giữ nguyên "Sửa đổi lần cuối" (cột có onupdate): điền dung lượng không phải là sửa tài liệu
            doc.updated_at = IssuedDocument.updated_at
            if doc.file_size is not None:
                filled += 1
        db.commit()
        print(f"Đã điền dung lượng {filled}/{len(documents)} tài liệu, lỗi {failed}.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
