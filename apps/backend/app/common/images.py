"""Đọc / nén ảnh người dùng tải lên.

Ảnh đại diện: nén rất nhỏ rồi lưu trên server (settings.AVATAR_DIR) - ngoại lệ duy nhất được user
duyệt lưu file trên server (mọi file khác lưu Google Drive). Thư mục không mount công khai."""

import io
import logging
import secrets
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import settings

logger = logging.getLogger(__name__)

IMAGE_MAX_UPLOAD_MB = 10
# 192px vuông: avatar lớn nhất trên app ~104px (trang cá nhân) vẫn nét trên màn hình 2x. Mỗi ảnh ~6-10 KB
AVATAR_SIZE = 192
AVATAR_QUALITY = 72
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP", "GIF", "BMP"}

# Chặn "bom giải nén" (ảnh khai báo kích thước khổng lồ) - 50 megapixel là quá đủ cho ảnh chụp điện thoại
Image.MAX_IMAGE_PIXELS = 50_000_000


# Ảnh minh họa (chụp màn hình, ảnh điện thoại): cạnh ngắn 1600px vẫn đọc rõ chữ, kể cả ảnh chụp màn hình rất dài
PHOTO_SHORT_SIDE = 1600
PHOTO_LONG_SIDE = 8000
PHOTO_QUALITY = 85


def _read_image(file: UploadFile) -> Image.Image:
    """Mở ảnh tải lên, xoay đúng chiều theo EXIF, đổi về RGB nền trắng.
    Không tin đuôi file / content-type: mở thử bằng Pillow."""
    if file.size and file.size > IMAGE_MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Ảnh vượt quá {IMAGE_MAX_UPLOAD_MB}MB",
        )
    try:
        image = Image.open(file.file)
        if image.format not in ALLOWED_FORMATS:
            raise UnidentifiedImageError
        image.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="File không phải ảnh hợp lệ (chấp nhận JPG, PNG, WEBP, GIF, BMP)",
        ) from None

    image = ImageOps.exif_transpose(image)
    if image.mode in ("RGBA", "LA", "P"):
        # Nền trắng cho ảnh trong suốt (JPEG không có kênh trong suốt)
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return image.convert("RGB")


def _to_jpeg(image: Image.Image, quality: int) -> bytes:
    output = io.BytesIO()
    image.save(output, format="JPEG", quality=quality, optimize=True, progressive=True)
    return output.getvalue()


def compress_avatar(file: UploadFile) -> bytes:
    """Cắt vuông giữa ảnh, thu về 192x192 và nén JPEG: ảnh vài MB còn khoảng 6-10 KB."""
    image = ImageOps.fit(_read_image(file), (AVATAR_SIZE, AVATAR_SIZE), method=Image.Resampling.LANCZOS)
    return _to_jpeg(image, AVATAR_QUALITY)


def compress_photo(file: UploadFile) -> bytes:
    """Thu nhỏ (giữ tỉ lệ) và nén JPEG; ảnh lưu lại không còn EXIF (vị trí chụp, tên máy)."""
    image = _read_image(file)
    scale = min(1, PHOTO_SHORT_SIDE / min(image.size), PHOTO_LONG_SIDE / max(image.size))
    if scale < 1:
        size = tuple(max(1, round(side * scale)) for side in image.size)
        image = image.resize(size, Image.Resampling.LANCZOS)
    return _to_jpeg(image, PHOTO_QUALITY)


def _avatar_dir() -> Path:
    path = Path(settings.AVATAR_DIR)
    path.mkdir(parents=True, exist_ok=True)
    return path


def avatar_path(file_name: str) -> Path | None:
    """Đường dẫn file ảnh; None nếu tên file không hợp lệ (chặn ../ thoát khỏi thư mục)."""
    if not file_name or Path(file_name).name != file_name:
        return None
    return _avatar_dir() / file_name


def save_avatar(employee_id: int, content: bytes) -> str:
    """Ghi ảnh đã nén với tên mới (đổi tên mỗi lần đổi ảnh -> trình duyệt không dùng ảnh cũ trong cache)."""
    file_name = f"{employee_id}-{secrets.token_hex(5)}.jpg"
    path = _avatar_dir() / file_name
    temp = path.with_suffix(".tmp")
    temp.write_bytes(content)
    temp.replace(path)
    return file_name


def delete_avatar(file_name: str) -> None:
    path = avatar_path(file_name)
    try:
        if path is not None:
            path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Không xóa được ảnh đại diện cũ: %s", file_name)
