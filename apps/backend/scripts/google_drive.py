"""Công cụ cấu hình Google Drive cho phần Tài liệu văn bản ban hành.

  python scripts/google_drive.py auth    Đăng nhập OAuth, ghi mã mới vào secrets/google_token.env (không in ra
                                         màn hình) để chép vào .env. Dùng thư mục trong
                                         GOOGLE_DRIVE_FOLDER_ID; để trống thì tự tạo thư mục mới
  python scripts/google_drive.py check   Thử upload + tải về + xóa 1 file nhỏ bằng cấu hình hiện tại,
                                         báo hạn của mã kết nối
"""

import io
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import httpx

from app.common import google_drive
from app.common.dates import VN_TIMEZONE
from app.core.config import settings

REDIRECT_URI = "http://localhost:8765"
# Chỉ truy cập file do chính app tạo ra - đủ dùng khi thư mục cũng do app tạo. Thư mục có sẵn thì app
# không nhìn thấy bằng quyền này, phải xin quyền Drive đầy đủ (google_drive.SCOPE).
APP_FILES_SCOPE = "https://www.googleapis.com/auth/drive.file"


# Thư mục secrets/ không vào git, không vào image
TOKEN_FILE = Path(__file__).resolve().parent.parent / "secrets" / "google_token.env"


def _print_expiry(token_response: dict) -> None:
    """Google chỉ trả refresh_token_expires_in khi mã có hạn (app Testing: 7 ngày; hoặc cấp quyền có thời hạn)."""
    seconds = token_response.get("refresh_token_expires_in")
    if seconds:
        until = datetime.now(VN_TIMEZONE) + timedelta(seconds=seconds)
        print(f"Hạn mã kết nối: {until:%d/%m/%Y %H:%M} (giờ VN) - sau đó phải chạy lại auth")
    else:
        print("Hạn mã kết nối: không giới hạn")


def _use_existing_folder(headers: dict[str, str], folder_id: str) -> None:
    response = httpx.get(
        f"{google_drive.FILES_URL}/{folder_id}",
        headers=headers,
        params={"fields": "name,mimeType,capabilities(canAddChildren)", "supportsAllDrives": "true"},
    )
    if response.status_code == 404:
        sys.exit("Tài khoản vừa đăng nhập không thấy thư mục trong GOOGLE_DRIVE_FOLDER_ID. Kiểm tra lại link/tài khoản.")
    if response.status_code != 200:
        sys.exit(f"Không đọc được thư mục (đã bật Google Drive API và tick đủ quyền chưa?): {response.text}")
    folder = response.json()
    if folder["mimeType"] != "application/vnd.google-apps.folder":
        sys.exit("GOOGLE_DRIVE_FOLDER_ID không phải là thư mục.")
    if not folder["capabilities"]["canAddChildren"]:
        sys.exit(f"Tài khoản vừa đăng nhập không có quyền thêm file vào thư mục \"{folder['name']}\".")
    print(f"\nĐã nhận thư mục: {folder['name']}")


def _create_folder(headers: dict[str, str]) -> str:
    response = httpx.post(
        google_drive.FILES_URL,
        headers=headers,
        json={"name": "HKMedi One - Tài liệu ban hành", "mimeType": "application/vnd.google-apps.folder"},
    )
    if response.status_code != 200:
        sys.exit(f"Không tạo được thư mục (đã bật Google Drive API chưa?): {response.text}")
    return response.json()["id"]


def auth() -> None:
    client_id, client_secret = settings.GOOGLE_OAUTH_CLIENT_ID, settings.GOOGLE_OAUTH_CLIENT_SECRET
    if not (client_id and client_secret):
        sys.exit("Điền GOOGLE_OAUTH_CLIENT_ID và GOOGLE_OAUTH_CLIENT_SECRET vào .env trước (xem README).")

    folder_id = settings.GOOGLE_DRIVE_FOLDER_ID
    query = {
        "client_id": client_id,
        "redirect_uri": REDIRECT_URI,
        "response_type": "code",
        "scope": google_drive.SCOPE if folder_id else APP_FILES_SCOPE,
        "access_type": "offline",
        "prompt": "consent",
    }
    print("1. Mở link sau, đăng nhập tài khoản Google sẽ chứa tài liệu và bấm đồng ý:\n")
    print(f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(query)}\n")
    print("2. Trình duyệt sẽ chuyển tới trang localhost:8765 báo KHÔNG MỞ ĐƯỢC - như vậy là đúng.")
    pasted = input("   Copy toàn bộ địa chỉ trên thanh địa chỉ rồi dán vào đây: ").strip()
    code = parse_qs(urlparse(pasted).query).get("code", [""])[0]
    if not code:
        sys.exit("Không thấy mã xác thực trong địa chỉ vừa dán.")

    response = httpx.post(
        google_drive.TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": REDIRECT_URI,
        },
    )
    if response.status_code != 200 or "refresh_token" not in response.json():
        sys.exit(f"Google từ chối cấp quyền (HTTP {response.status_code}). Chạy lại lệnh và thử lần nữa.")
    tokens = response.json()

    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    if folder_id:
        _use_existing_folder(headers, folder_id)
    else:
        new_folder_id = _create_folder(headers)

    lines = [f"GOOGLE_OAUTH_REFRESH_TOKEN={tokens['refresh_token']}"]
    if not folder_id:
        lines.append(f"GOOGLE_DRIVE_FOLDER_ID={new_folder_id}")
    TOKEN_FILE.parent.mkdir(exist_ok=True)
    TOKEN_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    TOKEN_FILE.chmod(0o600)

    print()
    _print_expiry(tokens)
    print("\n3. XONG. Mã mới đã ghi vào apps/backend/secrets/google_token.env (giữ bí mật).")
    print("   Chép vào .env của từng môi trường, tạo lại backend, chạy check, rồi xóa file này.")


def check() -> None:
    content = b"HKMedi One - kiem tra ket noi"
    try:
        file = google_drive.upload_file(io.BytesIO(content), len(content), "hkmedi-kiem-tra.txt", "text/plain")
        print("Upload: OK")
        downloaded = b"".join(google_drive.iter_download(google_drive.open_download(file.id)))
        print("Tải về:", "OK" if downloaded == content else "SAI NỘI DUNG")
        google_drive.delete_file(file.id)
        print("Xóa: OK")
        if settings.GOOGLE_OAUTH_REFRESH_TOKEN:
            response = httpx.post(google_drive.TOKEN_URL, data=google_drive._token_request_body())
            response.raise_for_status()
            _print_expiry(response.json())
    except google_drive.DriveError as exc:
        sys.exit(f"LỖI: {exc}")


if __name__ == "__main__":
    commands = {"auth": auth, "check": check}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        sys.exit(__doc__)
    commands[sys.argv[1]]()
