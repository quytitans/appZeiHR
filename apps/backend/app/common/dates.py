from datetime import date, datetime, timedelta, timezone

# Server chạy giờ UTC; Việt Nam không có giờ mùa hè nên dùng độ lệch cố định
VN_TIMEZONE = timezone(timedelta(hours=7))


def today_vn() -> date:
    """Ngày hôm nay theo giờ Việt Nam (date.today() của server chậm 1 ngày trong khoảng 0h-7h sáng)."""
    return datetime.now(VN_TIMEZONE).date()
