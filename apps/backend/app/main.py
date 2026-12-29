import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.common import system_log
from app.core.config import settings
from app.modules.access.router import router as access_router
from app.modules.attendance.router import router as attendance_router
from app.modules.auth.router import router as auth_router
from app.modules.benefits.router import router as benefits_router
from app.modules.contracts.router import router as contracts_router
from app.modules.dev_tools.router import router as dev_tools_router
from app.modules.dev_requests.router import router as dev_requests_router
from app.modules.documents.router import router as documents_router
from app.modules.personnel.router import router as personnel_router
from app.modules.system_logs.router import router as system_logs_router
from app.modules.system_status.router import router as system_status_router
from app.modules.training.attempt_router import router as my_exam_router
from app.modules.training.exam_router import router as exam_router
from app.modules.training.results_router import router as exam_results_router
from app.modules.training.router import router as training_router
from app.modules.training.practice_router import router as practice_router
from app.modules.training.survey_router import router as survey_router
from app.modules.users.router import router as users_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Đầu mỗi tháng tự xóa nhật ký lỗi quá hạn
    stop = threading.Event()
    threading.Thread(target=system_log.run_cleanup, args=(stop,), name="system-log-cleanup", daemon=True).start()
    yield
    stop.set()


app = FastAPI(title=settings.PROJECT_NAME, lifespan=lifespan)

# Tự ghi mọi lỗi vào nhật ký (trang Quản trị › Nhật ký lỗi). Phải đứng trước CORSMiddleware
system_log.install(app)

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
app.include_router(training_router, prefix=api_router_prefix)
app.include_router(survey_router, prefix=api_router_prefix)
app.include_router(practice_router, prefix=api_router_prefix)
app.include_router(exam_router, prefix=api_router_prefix)
app.include_router(my_exam_router, prefix=api_router_prefix)
app.include_router(exam_results_router, prefix=api_router_prefix)
app.include_router(dev_requests_router, prefix=api_router_prefix)
app.include_router(system_logs_router, prefix=api_router_prefix)
app.include_router(system_status_router, prefix=api_router_prefix)
if settings.is_local:
    # Đăng nhập nhanh vào bất kỳ tài khoản nào để test - KHÔNG BAO GIỜ gắn ở dev/product
    app.include_router(dev_tools_router, prefix=api_router_prefix)


@app.get("/health", tags=["health"])
def health_check():
    return {"status": "ok"}


@app.get(f"{api_router_prefix}/meta", tags=["health"])
def app_meta():
    """Công khai: giao diện đọc môi trường lúc chạy (dải "DEV") - cùng 1 image cho dev và product."""
    return {"env": settings.APP_ENV}
