"""Seed câu hỏi mẫu cho Ngân hàng câu hỏi từ seed_data/questions.json. Chạy lại an toàn: câu đã có thì bỏ qua.

Chạy: docker compose exec backend python scripts/seed_questions.py
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select

from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.training import Question
from app.modules.training.schemas import QuestionImportRow, QuestionOptionIn
from app.modules.training.service import add_questions, check_options, content_hash, true_false_options

DATA_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "seed_data", "questions.json")


def _options(item: dict) -> list[QuestionOptionIn]:
    """Đúng / Sai: "correct" là true / false; trắc nghiệm: vị trí (từ 0) các phương án đúng."""
    if item["type"] == "true_false":
        return true_false_options(item["correct"])
    return [
        QuestionOptionIn(content=text, is_correct=index in item["correct"]) for index, text in enumerate(item["options"])
    ]


def main() -> None:
    with open(DATA_FILE, encoding="utf-8") as f:
        groups = json.load(f)
    db = SessionLocal()
    try:
        existing = set(db.scalars(select(Question.content_hash)))
        rows = [
            QuestionImportRow(
                row_number=0,
                content=item["content"],
                category=group["category"],
                difficulty=item["difficulty"],
                type=item["type"],
                options=_options(item),
                status="exists" if content_hash(item["content"]) in existing else "new",
            )
            for group in groups
            for item in group["questions"]
        ]
        for row in rows:
            if error := check_options(row.type, row.options):
                raise SystemExit(f"{row.content}: {error}")
        created = add_questions(db, rows, None)
        db.commit()
        print(f"Câu hỏi mẫu: thêm {created}, đã có {len(rows) - created}.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
