from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.modules.access.router import router as access_router
from app.modules.attendance.router import router as attendance_router
from app.modules.auth.router import router as auth_router
from app.modules.benefits.router import router as benefits_router
from app.modules.contracts.router import router as contracts_router
from app.modules.dev_requests.router import router as dev_requests_router
from app.modules.documents.router import router as documents_router
from app.modules.personnel.router import router as personnel_router
from app.modules.users.router import router as users_router

app = FastAPI(title=settings.PROJECT_NAME)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Cho frontend đọc tên file khi tải (vd file Excel xuất danh sách)
    expose_headers=["Content-Disposition"],
)

# Không phục vụ file tĩnh nào từ ổ đĩa server: file đính kèm nằm trên Google Drive, tải qua API có kiểm
# tra quyền; ảnh đại diện cũng chỉ trả qua API có đăng nhập.

api_router_prefix = settings.API_V1_PREFIX
app.include_router(auth_router, prefix=api_router_prefix)
app.include_router(users_router, prefix=api_router_prefix)
app.include_router(personnel_router, prefix=api_router_prefix)
app.include_router(contracts_router, prefix=api_router_prefix)
app.include_router(benefits_router, prefix=api_router_prefix)
app.include_router(attendance_router, prefix=api_router_prefix)
app.include_router(documents_router, prefix=api_router_prefix)
app.include_router(access_router, prefix=api_router_prefix)
app.include_router(dev_requests_router, prefix=api_router_prefix)


@app.get("/health", tags=["health"])
def health_check():
    return {"status": "ok"}


@app.get(f"{api_router_prefix}/meta", tags=["health"])
def app_meta():
    """Công khai: giao diện đọc môi trường lúc chạy (dải "DEV") - cùng 1 image cho dev và product."""
    return {"env": settings.APP_ENV}
