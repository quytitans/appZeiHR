"""Dùng chung cho thao tác hàng loạt của Đào tạo nội bộ: API trả 200 dù có dòng bị bỏ qua nên phải tự ghi nhật ký."""

from app.common import system_log
from app.models.system_log import LogLevel
from app.modules.training.schemas import BulkResultOut, BulkSkipOut

NOT_FOUND = "Không còn tồn tại (có thể vừa bị người khác xóa)"


def finish(action: str, done: int, skipped: list[BulkSkipOut], hint: str | None = None) -> BulkResultOut:
    """Trả kết quả; có dòng bị bỏ qua thì ghi nhật ký kèm từng lý do."""
    if skipped:
        system_log.record(
            LogLevel.WARNING,
            f"{action}: bỏ qua {len(skipped)}/{done + len(skipped)} mục. "
            + "; ".join(f"{s.code}: {s.reason}" for s in skipped[:5]),
            hint=hint,
            details={"done": done, "skipped": [s.model_dump() for s in skipped]},
        )
    return BulkResultOut(done=done, skipped=skipped)
