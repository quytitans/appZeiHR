# Deployment — HKMedi One

Ghi chú cấu hình để deploy lên hosting thật (không phải máy dev). Đọc file này TRƯỚC khi deploy lần đầu.

## 1. Danh sách biến môi trường

### Backend (`apps/backend`)

| Biến | Dev (local) | Production | Ghi chú |
| --- | --- | --- | --- |
| `DATABASE_URL` | `mysql+pymysql://hrm_user:...@db:3306/hrm_db` | connection string của MySQL managed (RDS, PlanetScale, Railway MySQL...) | Bắt buộc đổi. Không dùng container MySQL tự host cho production trừ khi tự quản lý backup/HA. |
| `SECRET_KEY` | sinh ngẫu nhiên, lưu trong `.env` (gitignored) | **secret khác**, lấy từ secret manager của hosting (Railway/Render/Fly Variables, AWS Secrets Manager...) | Không bao giờ dùng lại giá trị dev. Sinh bằng `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Đổi secret này sẽ vô hiệu hoá toàn bộ JWT đang phát hành. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 480 | tuỳ chính sách bảo mật (thường ngắn hơn, vd 60-120) | |
| `CORS_ORIGINS` | `http://localhost:5173` | domain thật của frontend, vd `https://hr.zeigroup.com` (nhiều domain cách nhau bởi dấu phẩy) | Sai giá trị này = frontend gọi API bị chặn CORS. |
| `UPLOAD_DIR` | `uploads` (đĩa cục bộ trong container) | **xem mục 3** | Đĩa container không bền vững trên hầu hết hosting (redeploy = mất file). |
| `MAX_UPLOAD_SIZE_MB` | 10 | tuỳ nhu cầu | |
| `GOOGLE_*` | xem README mục "Cấu hình Google Drive" | tài khoản/thư mục riêng cho production | Nơi lưu file của Tài liệu văn bản ban hành. Nếu có reverse proxy, giới hạn body phải lớn hơn `DOCUMENT_MAX_SIZE_MB` (25) và timeout đủ dài cho upload. |

### Frontend (`apps/frontend`)

| Biến | Dev (local) | Production | Ghi chú |
| --- | --- | --- | --- |
| `VITE_API_URL` | `http://localhost:8001/api/v1` | `https://api.your-domain.com/api/v1` | **Bake tại build-time**, không phải runtime — xem mục 2. |

### MySQL (chỉ áp dụng nếu tự host DB bằng Docker, không dùng managed DB)

`MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` — đổi hết sang giá trị mới nếu tự host, hoặc bỏ qua toàn bộ nếu dùng managed MySQL (khi đó chỉ cần `DATABASE_URL`).

## 2. Gotcha quan trọng nhất: Vite bake `VITE_API_URL` lúc build, không phải lúc chạy

Khác với backend (đọc `.env` mỗi lần container khởi động), `VITE_API_URL` được Vite nhúng thẳng vào file JS tại thời điểm `npm run build`. Đặt biến môi trường trên hosting **sau khi** đã build sẽ không có tác dụng gì.

- Dùng `apps/frontend/Dockerfile` (production, multi-stage + Nginx) và truyền đúng URL backend qua build-arg:
  ```bash
  docker build --build-arg VITE_API_URL=https://api.your-domain.com/api/v1 \
    -t zei-hr-frontend apps/frontend
  ```
- Nếu hosting build tự động từ Git (Vercel/Netlify/Render static site...), cấu hình `VITE_API_URL` trong phần **build environment variables** của platform đó, không phải "runtime env".
- Đổi domain backend sau này bắt buộc phải **build lại** frontend, không thể sửa bằng cách restart container.

## 3. Lưu trữ file upload (hợp đồng PDF)

Hiện tại backend lưu file PDF hợp đồng trực tiếp lên đĩa container (`UPLOAD_DIR`, mặc định `uploads/`), phục vụ qua `/files/...` (xem `app/main.py` mount `StaticFiles`). Điều này **chỉ phù hợp cho self-host 1 instance có volume bền vững** (đúng như `docker-compose.yml` local đang làm — mount `./apps/backend:/app`).

Khi deploy lên hosting kiểu container ephemeral (Railway/Render/Fly/K8s không có volume, hoặc scale nhiều instance):
- File sẽ **mất khi container restart/redeploy**, hoặc **không đồng bộ giữa các instance**.
- Cần thay bằng object storage (S3-compatible: AWS S3, Cloudflare R2, MinIO...) trước khi lên production thật. Đây là việc **chưa làm** trong scaffold này — điểm cần làm tiếp theo, không phải lỗi.
- Nếu hosting có volume bền vững gắn theo container (vd Railway Volumes, Fly Volumes), có thể tiếp tục dùng đĩa cục bộ bằng cách mount volume vào đúng `UPLOAD_DIR`.

## 4. Database schema: dùng Alembic migration, không dùng `create_all`

Schema được quản lý bằng Alembic (`apps/backend/alembic/versions/`). Quy trình deploy đúng:

1. Trước khi start server mới, chạy `alembic upgrade head` (một lần, không chạy song song nhiều instance cùng lúc để tránh migration lock conflict).
2. Nhiều hosting có khái niệm "release command"/"pre-deploy command" riêng biệt với "start command" — đặt `alembic upgrade head` vào đó, `uvicorn app.main:app` vào start command. Không nhét cả hai vào chung 1 lệnh như `docker-compose.yml` local đang làm (cách đó chỉ hợp lý khi chạy 1 instance duy nhất).
3. `scripts/seed.py` chỉ tạo 1 tài khoản System Admin mặc định (`admin@hrm.local` / `Admin@123`) — **phải sửa `DEFAULT_ADMIN_EMAIL`/`DEFAULT_ADMIN_PASSWORD` trong script trước khi chạy seed trên production**, vì tài khoản seed này không bị bắt đổi mật khẩu ở lần đăng nhập đầu (đổi được sau ở Trang cá nhân). Script in mật khẩu ra log và tạo lại tài khoản mặc định nếu không tìm thấy email đó, nên chỉ chạy seed một lần, không đặt vào start command. Không commit mật khẩu thật.
4. Khi thay đổi model (`apps/backend/app/models/`), luôn sinh migration mới bằng `alembic revision --autogenerate -m "..."` và review file sinh ra trước khi commit — không sửa schema production bằng tay.

## 5. Checklist trước khi deploy lần đầu

- [ ] `SECRET_KEY` production khác dev, lưu trong secret manager của hosting.
- [ ] `DATABASE_URL` trỏ tới MySQL managed (không phải container tạm).
- [ ] `CORS_ORIGINS` là domain frontend thật (https).
- [ ] Frontend build với đúng `VITE_API_URL` production (build-arg, không phải env runtime).
- [ ] Xác định giải pháp lưu file upload (object storage hoặc volume bền vững) trước khi có nhân sự thật upload hợp đồng.
- [ ] Chạy `alembic upgrade head` trước khi start server mới.
- [ ] Đặt email/mật khẩu admin riêng trong `scripts/seed.py` trước khi seed (không dùng `Admin@123`, không commit), chỉ seed một lần.
- [ ] Google Drive: làm hết mục 6, `scripts/google_drive.py check` báo OK cả 3 dòng trên server production.
- [ ] Không có tài khoản test `@zeigroup.test` (mục 8).
- [ ] Frontend chạy bằng bản build (`apps/frontend/Dockerfile`), không chạy `npm run dev`: bản dev có nút "đổi tài khoản" đăng nhập nhanh không cần mật khẩu.
- [ ] Không mở Adminer (8080) và MySQL (3306) ra internet; không dùng `docker-compose.yml` của dev để chạy production (đang bật `--reload` và mount code).
- [ ] Chặn truy cập công khai vào `/files/...` hoặc chuyển sang endpoint có kiểm tra quyền trước khi có hợp đồng thật (xem mục 7).
- [ ] Có cơ chế backup định kỳ cho MySQL (yêu cầu phi chức năng 4.2 trong SRS).

## 6. Google Drive (Tài liệu văn bản ban hành)

Cách lấy từng giá trị: README mục "Cấu hình Google Drive". Phần dưới là những điểm dễ vướng khi lên production.

**Biến cần đặt trên hosting** (trong secret manager, không commit): `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`. Giá trị không cần dấu `""`. Đổi biến xong phải tạo lại container (`docker compose up -d backend` hoặc redeploy), `restart` không nạp lại.

**Publish app Google trước khi chạy thật.** App OAuth ở chế độ *Testing* thì refresh token hết hạn sau 7 ngày, upload và tải file sẽ ngừng. Trạng thái ngày 22/12/2026: đang *Testing*, token hiện tại hết hạn khoảng **29/12/2026**. Để publish:
1. Có trang chủ và trang chính sách bảo mật mở được công khai trên tên miền thật, điền vào **Google Auth Platform → Branding** (hai ô này đang trống, nhiều khả năng là lý do nút *Publish app* bị khóa).
2. **Audience → Publish app**, trạng thái chuyển thành *In production*.
3. Chạy lại `auth` để lấy refresh token mới, vì token cấp lúc *Testing* vẫn hết hạn.

**Lấy token cho server:** lệnh `auth` cần trình duyệt và dán địa chỉ `localhost:8765`, nên chạy trên máy dev rồi chép token sang biến môi trường của hosting. Sau đó chạy `python scripts/google_drive.py check` ngay trên server.

**Tách production khỏi dev:** dùng thư mục Drive riêng, tốt nhất là tài khoản và OAuth client riêng. Dùng chung thì xóa vĩnh viễn hoặc thử nghiệm ở dev có thể đụng tới file thật.

**Vận hành:**
- Đổi thư mục (cùng tài khoản): chỉ đổi `GOOGLE_DRIVE_FOLDER_ID`. File cũ vẫn tải được vì app tìm theo mã file; có thể *di chuyển* file trên Drive, không tạo bản sao.
- Đổi tài khoản Google: chạy lại `auth`, chia sẻ thư mục cũ cho tài khoản mới. Xóa vĩnh viễn file cũ có thể bị Google từ chối do khác chủ sở hữu.
- Ai được chia sẻ thư mục trên Drive sẽ xem được file mà không qua phân quyền của app, nên hạn chế chia sẻ.
- Database chỉ giữ mã file: phải backup **cả** MySQL và thư mục Drive. Xóa vĩnh viễn trong app không qua thùng rác của Drive.
- File chiếm dung lượng của tài khoản Google đó, cần theo dõi để không đầy.

**Upload chậm hoặc lỗi trên hosting:** file đi qua backend (trình duyệt → backend → Drive). Reverse proxy cần cho body lớn hơn 25 MB và timeout dài, ví dụ Nginx: `client_max_body_size 30m; proxy_read_timeout 300s;`. Giới hạn 12 file tải lên cùng lúc tính **theo từng process**: chạy nhiều worker/instance thì tổng tăng tương ứng.

## 7. Hạn chế đã biết, cần xử lý trước hoặc ngay sau khi chạy thật

- **Database trống thì chưa upload tài liệu được:** upload bắt buộc chọn danh mục (Quy chế, Quyết định...), mà danh mục hiện chỉ được tạo bởi `scripts/seed_documents.py`, script này tạo kèm 30 tài liệu mẫu. Cần tách phần tạo danh mục ra script riêng hoặc thêm màn hình quản lý danh mục trước khi deploy.
- **`/files/...` không kiểm tra đăng nhập:** ai có link đều tải được hồ sơ/hợp đồng nhân viên. Tài liệu văn bản ban hành mới upload đã nằm trên Drive và có kiểm tra quyền, nhưng file cũ trên đĩa thì chưa.
- **Ảnh đại diện nhân viên lưu trên đĩa server** (`AVATAR_DIR`, mặc định `apps/backend/avatars/`, vài KB/ảnh, không mở công khai): cần volume bền vững như file upload ở mục 3, không có trong git.
- **Chưa có nhật ký xóa vĩnh viễn:** xóa xong không tra được ai xóa, lúc nào.
- **Các trang upload, Lưu trữ và hộp cảnh báo xóa chưa được thử trên màn hình điện thoại.**

## 8. Nếu mang dữ liệu từ máy dev lên

- File cũ còn nằm trong `apps/backend/uploads/`, thư mục này **không có trong git** và không được đóng vào image. Chuyển database thì phải chép cả thư mục này vào `UPLOAD_DIR` trên server, nếu không các tài liệu đó sẽ không tải được.
- Dữ liệu ở máy dev là dữ liệu mẫu. Nếu bắt đầu sạch: chạy `alembic upgrade head`, seed admin, rồi tạo nhóm nghiệp vụ trong app. Nhóm mới có sẵn danh mục "Khác"; admin thêm danh mục khác bằng nút **Danh mục** trong trang của nhóm.
- **Không chạy `seed_test_data.py` trên production:** script tạo các tài khoản test có mật khẩu chung đã công khai trong README. Nếu chuyển database từ dev lên thì phải xóa hoặc khóa các tài khoản `@zeigroup.test` và đổi mật khẩu `admin@hrm.local`.
- Migration `bcc0e0297882`, `a64c26265eae` và `e6a6c0bbbb05` (tách danh mục theo từng nhóm: mỗi nhóm được chép đủ danh mục dùng chung cũ + "Khác") chạy tự động cùng `alembic upgrade head`. Backup database trước khi chạy trên database đã có dữ liệu.

## 9. Cấu hình phân quyền mặc định (đã seed sẵn, không phải làm tay)

Các mặc định dưới đây **tự áp dụng khi chạy `alembic upgrade head`** hoặc nằm trong code — production không cần cấu hình tay. Sau khi chạy thật, System Admin đổi được tất cả bằng các nút **Phân quyền** trong app. Đổi mặc định thì sửa đúng chỗ ghi ở cột cuối, và thêm migration mới nếu cần áp cho dữ liệu đã có.

| Đối tượng | Mặc định | Seed / định nghĩa ở đâu |
|---|---|---|
| Mọi nhóm nghiệp vụ của Tài liệu văn bản ban hành | Chỉ **System Admin + chức danh CEO** xem được | Nhóm đã có: migration `3bf8d380c260`. Nhóm tạo mới + nút Reset: `DEFAULT_POSITION_TITLES["document-group"]` (`app/common/access.py`) |
| Upload tài liệu (`documents-upload`) | Chỉ **System Admin + CEO** | Migration `3bf8d380c260`; nút Reset: `DEFAULT_POSITION_TITLES["documents-upload"]` |
| Chức danh **CEO** | Được tạo nếu DB chưa có (cấp duyệt CEO) | Migration `3bf8d380c260` |
| Xem Lưu trữ tài liệu (`documents-archive`) | Chỉ System Admin | `ADMIN_DEFAULT_KEYS` (`app/common/access.py`) |
| Từng tài liệu trong nhóm | Theo nhóm (không giới hạn thêm), không khóa | Mặc định của bảng `issued_document_positions` / `issued_document_users` |
| Trang Hồ sơ nhân sự (`personnel`) | Chỉ System Admin | `ADMIN_DEFAULT_MODULE_KEYS` (`app/common/access.py`) + `adminOnlyByDefault` (`apps/frontend/src/config/modules.ts`) |
| Xem chi tiết hồ sơ / file đính kèm / xuất Excel nhân sự | Chỉ System Admin | `ADMIN_DEFAULT_KEYS` (`personnel-detail`, `personnel-files`, `personnel-export`) |
| Gửi yêu cầu phát triển (`dev-requests`) | Tất cả tài khoản gửi được và chỉ thấy đề xuất của mình; System Admin thấy tất cả và đổi trạng thái | `MODULE_KEYS` (`app/common/access.py`); quy tắc xem/sửa trong `app/modules/dev_requests/router.py` |
| Các chức năng chính khác ở trang chủ | Tất cả tài khoản | `MODULE_KEYS` (`app/common/access.py`) |
| Mật khẩu tài khoản mới tạo | `Hkmedi@123`, bắt đổi ở lần đăng nhập đầu | `DEFAULT_ACCOUNT_PASSWORD` (`app/core/security.py`) |

Lưu ý:
- Migration `3bf8d380c260` **chỉ áp cho nhóm / quyền upload chưa được phân quyền gì**, không đè cấu hình admin đã đặt. Chạy 1 lần duy nhất (Alembic ghi nhớ); downgrade không gỡ dữ liệu.
- Mặc định gắn theo **chức danh** CEO, không theo tài khoản: nhân sự nào được gán chức danh CEO trong Hồ sơ nhân sự (tài khoản đã liên kết hồ sơ) thì có quyền. Đổi tên chức danh CEO thì quyền vẫn giữ (gắn theo id), nhưng nhóm tạo mới sau đó sẽ không tự gán nữa vì code tìm theo tên.
- Nút **Reset về mặc định** trong popup Phân quyền đưa về đúng giá trị ở bảng trên (nhóm nghiệp vụ, upload: về CEO; các mục khác: về danh sách trống). Giá trị lấy từ backend: `DEFAULT_POSITION_TITLES` (`app/common/access.py`), qua `GET /access/modules/{key}/default` và `GET /documents/group-access-default`.
