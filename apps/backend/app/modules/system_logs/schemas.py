from datetime import datetime, timezone
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

from app.models.system_log import LogLevel, LogSource

# DB lưu giờ UTC không múi giờ -> trả kèm múi giờ để trình duyệt hiện đúng giờ địa phương
UtcDateTime = Annotated[datetime, PlainSerializer(lambda v: v.replace(tzinfo=timezone.utc).isoformat(), return_type=str)]


class SystemLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    created_at: UtcDateTime
    last_seen_at: UtcDateTime
    occurrences: int
    level: LogLevel
    source: LogSource
    feature: str
    message: str
    method: str | None
    path: str | None
    page: str | None
    status_code: int | None
    location: str | None
    username: str | None
    user_name: str | None


class SystemLogDetailOut(SystemLogOut):
    hint: str | None
    error_type: str | None
    traceback: str | None
    details: dict | None
    ip: str | None
    user_agent: str | None


class SystemLogPageOut(BaseModel):
    items: list[SystemLogOut]
    total: int
    error_count: int  # theo bộ lọc hiện tại, không tính lọc mức độ
    warning_count: int
    features: list[str]
    retention_months: int


class ClientErrorIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    error_type: str | None = Field(default=None, max_length=200)
    stack: str | None = Field(default=None, max_length=20000)
    component_stack: str | None = Field(default=None, max_length=10000)
