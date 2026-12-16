from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.document import DocumentStatus


class DocumentCategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str


class DocumentGroupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    description: str | None
    document_count: int = 0


class IssuedDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    category: DocumentCategoryOut
    group_id: int | None
    file_name: str
    file_url: str
    status: DocumentStatus
    created_at: datetime
    updated_at: datetime


class IssuedDocumentPageOut(BaseModel):
    items: list[IssuedDocumentOut]
    total: int
    page: int
    page_size: int
