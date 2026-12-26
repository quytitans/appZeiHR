from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Cấu hình ứng dụng, đọc từ biến môi trường / file .env."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Môi trường đang chạy: "local" (máy dev, docker-compose.yml), "dev" (dev.hkmedione.com), "product"
    # (hkmedione.com). Cùng 1 image cho dev và product - chỉ khác .env (DB, thư mục Drive, secret, tên miền).
    APP_ENV: str = "local"

    PROJECT_NAME: str = "HKMedi One API"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "mysql+pymysql://hrm_user:hrm_password@localhost:3306/hrm_db"

    SECRET_KEY: str = "change-me-to-a-random-secret-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    # Mật khẩu ban đầu của mọi tài khoản nhân viên mới tạo (bắt đổi ở lần đăng nhập đầu). Repo công khai nên
    # KHÔNG đặt giá trị mặc định ở đây; đọc qua get_default_account_password() (app/core/security.py).
    DEFAULT_ACCOUNT_PASSWORD: str = ""

    CORS_ORIGINS: str = "http://localhost:5173"

    # Ngưỡng ngày cảnh báo hợp đồng sắp hết hạn (SRS 3.2)
    CONTRACT_EXPIRY_WARNING_DAYS: list[int] = [30, 60]

    # KHÔNG lưu file trên ổ đĩa server: mọi file đính kèm nằm trên Google Drive (xem bên dưới).
    # Ngoại lệ duy nhất user đã duyệt: ảnh đại diện đã nén (vài KB/ảnh), không mount công khai -
    # chỉ trả qua API có đăng nhập (app/common/images.py).
    AVATAR_DIR: str = "avatars"

    # Tài liệu văn bản ban hành: file thật nằm trên Google Drive - xem app/common/google_drive.py
    GOOGLE_DRIVE_FOLDER_ID: str = ""
    GOOGLE_OAUTH_CLIENT_ID: str = ""
    GOOGLE_OAUTH_CLIENT_SECRET: str = ""
    GOOGLE_OAUTH_REFRESH_TOKEN: str = ""
    GOOGLE_SERVICE_ACCOUNT_FILE: str = ""
    DOCUMENT_MAX_SIZE_MB: int = 25
    # Số tài liệu tối đa trong 1 lần bấm Lưu, và số file 1 người dùng tải lên song song
    DOCUMENT_UPLOAD_MAX_FILES: int = 50
    DOCUMENT_UPLOAD_CONCURRENCY: int = 3

    @property
    def is_local(self) -> bool:
        return self.APP_ENV == "local"

    @property
    def is_product(self) -> bool:
        return self.APP_ENV == "product"

    @field_validator("GOOGLE_DRIVE_FOLDER_ID")
    @classmethod
    def _folder_id_from_link(cls, value: str) -> str:
        """Cho phép dán nguyên link thư mục Drive thay vì tự tách mã."""
        value = value.strip()
        if "/folders/" in value:
            value = value.split("/folders/", 1)[1]
        return value.split("?")[0].split("/")[0]

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
