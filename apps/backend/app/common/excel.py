"""Đọc file Excel người dùng gửi lên - dùng chung cho mọi chức năng nhập từ file. File chỉ nằm trong bộ nhớ."""

import io
import re
import unicodedata
import zipfile

from fastapi import HTTPException, UploadFile, status
from openpyxl import load_workbook

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_FILE_MB = 5
MAX_UNZIPPED_MB = 30  # mở đầy đủ (không phải read_only) mới đọc được link của ô, tốn bộ nhớ hơn


def text_key(value: object) -> str:
    """Khóa so sánh chữ: bỏ dấu, chữ thường, gộp khoảng trắng và dấu câu."""
    text = unicodedata.normalize("NFD", str(value or "").replace("Đ", "D").replace("đ", "d"))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn").lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text).split())


def bad_file(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail)


def read_upload(file: UploadFile) -> bytes:
    """Nội dung file .xlsx gửi lên, có kiểm tra đuôi file và dung lượng."""
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Chỉ nhận file Excel định dạng .xlsx"
        )
    content = file.file.read(MAX_FILE_MB * 1024 * 1024 + 1)
    if len(content) > MAX_FILE_MB * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=f"File vượt quá {MAX_FILE_MB}MB"
        )
    return content


def open_workbook(content: bytes):
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            if sum(item.file_size for item in archive.infolist()) > MAX_UNZIPPED_MB * 1024 * 1024:
                raise bad_file("File có nội dung quá lớn")
        # data_only: lấy giá trị đã tính của ô công thức
        return load_workbook(io.BytesIO(content), data_only=True)
    except HTTPException:
        raise
    except Exception as exc:
        raise bad_file("Không đọc được file. Vui lòng dùng file Excel định dạng .xlsx") from exc
