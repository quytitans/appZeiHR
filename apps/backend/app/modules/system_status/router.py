"""Tình trạng hệ thống (máy chủ, database, Google Drive, sao lưu) - chỉ System Admin.

Tách 2 API: phần máy chủ trả ngay, phần Google Drive phải chờ mạng (1-2 giây)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.common.access import ACCESS_ADMIN_ROLES
from app.common.deps import require_roles
from app.db.session import get_db
from app.modules.system_status import service
from app.modules.system_status.schemas import DriveStatusOut, ServerStatusOut

router = APIRouter(
    prefix="/system-status", tags=["system-status"], dependencies=[Depends(require_roles(*ACCESS_ADMIN_ROLES))]
)


@router.get("/server", response_model=ServerStatusOut)
def get_server_status(db: Session = Depends(get_db)):
    return service.server_status(db)


@router.get("/drive", response_model=DriveStatusOut)
def get_drive_status():
    return service.drive_status()
