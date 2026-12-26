# HKMedi One

Nền tảng web vận hành nội bộ **HKMedi One** của Zei Group (gom các chức năng nội bộ dùng chung cho toàn công ty), xây theo `srs_quan_ly_nhan_su.md` (đọc mục 6 "Phụ lục: Trạng thái triển khai hiện tại" trong file đó để biết chính xác hiện trạng code).

## Trạng thái hiện tại

- **Hồ sơ nhân sự (`/personnel`)**: triển khai đầy đủ Giai đoạn 1 — thêm mới hồ sơ (mã nhân viên **tự động sinh** từ họ tên dạng tên + chữ cái đầu họ/đệm, vd Đặng Văn Long → `longdv`, trùng với mã từng cấp (kể cả nhân viên đã nghỉ/bị xoá) thì thêm số `longdv1`, `longdv2`...; hiển thị xem trước ngay trên form, không cho sửa tay), duplicate-check CCCD, danh sách responsive (bảng desktop / thẻ mobile), tìm kiếm real-time đa trường có debounce, phân trang & sắp xếp (đồng bộ vào URL query string để giữ trạng thái khi bấm Back), upload + xem PDF hợp đồng lao động qua modal. Bấm tên nhân viên → trang chi tiết (`/personnel/:id`) xem/sửa đầy đủ thông tin.
- **Chấm công & Nghỉ phép (`/attendance`)**: ticket nghỉ phép theo workflow nhiều cấp, gồm 3 luồng:
  - Nhân viên → Trưởng phòng xác nhận → Giám đốc duyệt.
  - Trưởng phòng → Giám đốc duyệt.
  - Giám đốc → CEO duyệt.

  Cấp duyệt gắn theo Chức danh (Hồ sơ nhân sự › Phòng ban & chức danh). Nhân viên chỉ thấy ticket của mình; cấp quản lý có thêm tab "Chờ tôi xử lý". Có quỹ ngày nghỉ theo từng loại: form chặn gửi khi vượt quỹ, HR cấu hình quỹ cho từng nhân viên. Chi tiết ở SRS mục 3.4.1 và 3.4.2.
- **Hợp đồng, Phúc lợi, Quản lý tài sản**: frontend còn là trang placeholder (`/contracts`, `/benefits`, `/assets`), triển khai chi tiết ở các lần sau.
- **Auth/RBAC**: JWT + 4 vai trò hoạt động đầy đủ, khớp bảng phân quyền SRS mục 2.1.
- **Database**: MySQL, schema quản lý bằng Alembic migration (không dùng `create_all`).
- **Màu chủ đạo (brand color)**: navy HKMedi `#21408F` trên nền `#F3F7FF` — xem [Bảng màu thương hiệu](#bảng-màu-thương-hiệu-brand-color) bên dưới.
- **Deploy hosting**: xem [`DEPLOYMENT.md`](DEPLOYMENT.md) — chưa xong (còn thiếu object storage cho file upload, tách release/start command...).

## Công nghệ

| Layer | Công nghệ |
| --- | --- |
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS + React Router + TanStack Query + Zustand |
| Backend | Python FastAPI + SQLAlchemy 2.0 + Alembic |
| Database | MySQL 8 |
| Hạ tầng dev | Docker Compose (MySQL + Adminer + backend + frontend) |

## Cấu trúc thư mục

```
apps/
  backend/    # FastAPI (xem apps/backend/app)
  frontend/   # React + Vite (xem apps/frontend/src)
docker-compose.yml
DEPLOYMENT.md       # cấu hình & lưu ý khi deploy lên hosting
.env.example
```

## Chạy bằng Docker Compose (khuyến nghị)

```bash
cp .env.example .env
# Sinh SECRET_KEY và mật khẩu MySQL mới thay vì dùng giá trị mẫu, xem srs_quan_ly_nhan_su.md mục 6.5.
docker compose up -d --build
```

Backend tự chạy `alembic upgrade head` rồi seed tài khoản System Admin mặc định khi khởi động:

```
Tài khoản: admin
Mật khẩu:  ADMIN_INITIAL_PASSWORD trong .env (để trống thì xem log backend ở lần chạy đầu)
```

Mặc định các cổng là `FRONTEND_PORT=5173`, `BACKEND_PORT=8000`, `MYSQL_PORT=3306` — nếu máy bạn đã có project khác chiếm cổng này, đổi trong `.env` (nhớ sửa `VITE_API_URL` cho khớp `BACKEND_PORT` mới).

- Frontend: http://localhost:5173
- Backend Swagger UI: http://localhost:8000/docs (hoặc cổng đã đổi)
- Adminer (xem DB): http://localhost:8080 (server: `db`, user/pass theo `.env`)

### Dữ liệu test (chỉ môi trường dev)

```bash
docker compose exec backend python scripts/seed_test_data.py
```

Lệnh này seed các dữ liệu sau:
- Phòng ban, chức danh (đã gán cấp duyệt) và 17 nhân viên kèm tài khoản: 10 nhân viên, 3 trưởng phòng, 2 giám đốc, 1 CEO, 1 HR. Cộng thêm `admin` là đủ 18 tài khoản.
- Chuỗi quản lý: nhân viên → trưởng phòng → Giám đốc → CEO.
- Hợp đồng, phúc lợi, chấm công 2 tuần gần nhất, và đơn nghỉ ở đủ các trạng thái của workflow.

Phân quyền mặc định: **mọi chỗ có nút Phân quyền = System Admin + chức danh CEO**, tự seed khi tạo DB mới (`scripts/seed.py` gọi `scripts/seed_access_defaults.py`). Vì vậy tài khoản test không phải CEO sẽ không thấy chức năng nào cho tới khi admin cấp quyền (nút Phân quyền hoặc trang Quản lý phân quyền). DB đã có dữ liệu: `docker compose exec backend python scripts/seed_access_defaults.py` chỉ điền chỗ chưa cấu hình; thêm `--reset-all` để đưa tất cả về mặc định.

Thông tin tài khoản:
- Tài khoản: mã NV, ví dụ `tambt`.
- Mật khẩu chung: `Test@123`.

Tài liệu văn bản ban hành (9 nhóm nghiệp vụ, mỗi nhóm 6 danh mục + "Khác", 30 tài liệu kèm file PDF mẫu sinh tự động - đẩy lên Google Drive nếu máy đã cấu hình `GOOGLE_*`, chưa cấu hình thì chỉ tạo bản ghi, không có file):

```bash
docker compose exec backend python scripts/seed_documents.py
```

Script chạy lại nhiều lần vẫn an toàn: nếu đã có dữ liệu thì tự bỏ qua. Muốn làm lại từ đầu: `docker compose down -v` rồi `up -d`, sau đó chạy lại lệnh trên.

Khi chạy local, chân trang có nút **"Dev · đổi tài khoản"** (TẠM THỜI): mở ra, tìm theo tên / tài khoản / chức danh / phòng ban rồi chọn là vào ngay tài khoản đó, không cần mật khẩu của họ và không bị bắt đổi mật khẩu lần đầu (muốn thử màn đó thì đăng nhập tay). Danh sách lấy từ DB: mọi tài khoản đang hoạt động. Cần đặt `VITE_DEV_ADMIN_PASSWORD` trong `.env` = mật khẩu admin local. API nằm ở `apps/backend/app/modules/dev_tools/`, chỉ được gắn khi `APP_ENV=local`. Khi hoàn thiện app thì xóa thư mục đó, [`DevRoleSwitcher.tsx`](apps/frontend/src/components/layout/DevRoleSwitcher.tsx) và dòng `<DevRoleSwitcher />` trong `PageShell.tsx`.

## Cấu hình Google Drive (upload Tài liệu văn bản ban hành)

File thật lưu trên Google Drive, database chỉ giữ thông tin và link. File trên Drive ở chế độ riêng tư; người dùng tải qua backend để kiểm tra đúng phân quyền. Chưa cấu hình thì trang upload báo "Chưa cấu hình Google Drive", các phần khác vẫn chạy bình thường.

Chọn **một** trong hai cách.

### Cách A: tài khoản Google (Gmail thường hoặc Workspace)

1. Vào https://console.cloud.google.com, tạo một project.
2. **APIs & Services → Library**: tìm **Google Drive API**, bấm **Enable**.
3. **OAuth consent screen**: điền tên app và email. Chọn **Internal** nếu dùng Workspace. Nếu chọn **External** thì bấm **Publish app** để chuyển sang *In production* (để ở *Testing* thì token hết hạn sau 7 ngày).
4. **Credentials → Create credentials → OAuth client ID**, loại **Desktop app**. Điền `GOOGLE_OAUTH_CLIENT_ID` và `GOOGLE_OAUTH_CLIENT_SECRET` vào `.env`.
5. Chọn nơi lưu file:
   - **Thư mục có sẵn**: dán link thư mục vào `GOOGLE_DRIVE_FOLDER_ID`. App sẽ xin quyền truy cập toàn bộ Drive của tài khoản đó (Google không cho xin quyền riêng một thư mục), nên dùng tài khoản Google riêng cho app nếu được.
   - **Để app tự tạo thư mục**: để trống `GOOGLE_DRIVE_FOLDER_ID`. App chỉ xin quyền với file do chính nó tạo.
6. Nạp cấu hình và lấy các giá trị còn lại:

   ```bash
   docker compose up -d backend
   docker compose exec backend python scripts/google_drive.py auth
   ```

7. Chép (các) dòng trong `apps/backend/secrets/google_token.env` vào `.env`, rồi xóa file đó.

### Cách B: service account + Shared Drive (chỉ Google Workspace)

1. Làm bước 1 và 2 của Cách A.
2. **Credentials → Create credentials → Service account**, sau đó tạo **key** dạng JSON. Lưu thành `apps/backend/secrets/google-service-account.json` (thư mục này không vào git).
3. Tạo một **Shared Drive**, thêm email của service account với vai trò **Manager** (vai trò thấp hơn không xóa vĩnh viễn được). Thư mục trong *My Drive* không dùng được vì service account không có dung lượng riêng.
4. Điền `GOOGLE_SERVICE_ACCOUNT_FILE=secrets/google-service-account.json` và `GOOGLE_DRIVE_FOLDER_ID` (link thư mục).

### Kiểm tra

```bash
docker compose up -d backend    # nạp lại .env ("restart" không nạp lại)
docker compose exec backend python scripts/google_drive.py check
```

Ba dòng Upload / Tải về / Xóa đều `OK` là dùng được.

## Chạy thủ công (không dùng Docker)

### Backend

```bash
cd apps/backend
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
copy .env.example .env        # rồi sửa DATABASE_URL trỏ tới MySQL đang chạy
alembic upgrade head          # tạo schema từ migration
python scripts/seed.py        # seed admin mặc định
uvicorn app.main:app --reload
```

### Frontend

```bash
cd apps/frontend
npm install
copy .env.example .env
npm run dev
```

Mở http://localhost:5173.

## Bảng màu thương hiệu (brand color)

Định nghĩa tại [`apps/frontend/tailwind.config.js`](apps/frontend/tailwind.config.js) dưới tên `brand` (alias `primary`), theo bộ nhận diện HKMedi: nền `#F3F7FF` / `#FFFFFF`, chữ/nhấn `#21408F` (navy) / `#000000`. Quy tắc dùng chi tiết: [CLAUDE.md](CLAUDE.md) mục "Màu thương hiệu HKMedi".

| Token | Hex | Dùng cho |
| --- | --- | --- |
| `brand-50` | `#F3F7FF` | **Màu chính (nền)** — nền trang, đầu bảng, chip nhạt |
| `brand-100` / `brand-200` | `#E4ECFC` / `#C9D8F7` | Hover nền nhạt, viền nhạt |
| `brand-500` | `#466CC6` | Focus ring, chấm/icon nhấn nhỏ |
| `brand-700` | `#21408F` | **Màu phụ (chữ/nhấn)** — nút chính, link, tab active, logo, hero |
| `brand-800` | `#1A3374` | Hover của nút chính |

Logo chính thức: [`apps/frontend/public/brand/logo-hkmedi.png`](apps/frontend/public/brand/logo-hkmedi.png), hiển thị qua component [`BrandLogo`](apps/frontend/src/components/ui/BrandLogo.tsx) ở Header và màn Đăng nhập. Favicon tab trình duyệt và icon app (`public/brand/favicon-32.png`, `favicon.ico`, `apple-touch-icon.png`, `icon-512.png`) là phần chữ "HK" cắt từ logo, chữ trắng trên nền navy `#21408F`.

## Kiến trúc backend (tóm tắt)

- `app/core`: cấu hình (`config.py`), bảo mật/JWT (`security.py`).
- `app/common/deps.py`: `get_current_user`, `require_roles(...)` — RBAC dependency dùng cho mọi router, khớp 4 vai trò trong SRS mục 2.1 (`employee`, `line_manager`, `hr_admin`, `system_admin`).
- File đính kèm: **không lưu trên ổ đĩa server**. `app/common/google_drive.py` (Drive API) + `app/modules/documents/files.py` (kiểm tra, upload, tải, xem trước, xóa - dùng chung cho tài liệu và hồ sơ nhân sự). Ngoại lệ: ảnh đại diện đã nén ở `app/common/images.py` (`AVATAR_DIR`).
- `app/models`: SQLAlchemy models chia theo domain (`user`, `personnel`, `contract`, `benefit`, `attendance`).
- `app/modules/<domain>`: mỗi phân hệ gồm `router.py` + `schemas.py` + `service.py` (personnel là mẫu tham chiếu đầy đủ nhất: search/pagination/duplicate-check/upload).
- `alembic/versions/`: migration quản lý schema — khi đổi model, chạy `alembic revision --autogenerate -m "..."` và review trước khi commit, không sửa DB production bằng tay.

## Kiến trúc frontend (tóm tắt)

- `src/api/`: axios client (`client.ts`, tự đính JWT) + hàm gọi API theo domain (`personnel.ts`).
- `src/components/ui/`: component dùng chung (Button, Modal, Pagination, Icon...) — mọi màn hình mới nên tái dùng thay vì viết lại.
- `src/features/<domain>/`: 1 phân hệ = 1 thư mục, gồm trang chính + `components/` con. Xem `src/features/personnel/` làm mẫu tham chiếu đầy đủ (table + card responsive, debounced search, form modal, PDF viewer modal).
- `src/hooks/useDebouncedValue.ts`: debounce dùng cho ô tìm kiếm real-time.
- `src/store/authStore.ts`: Zustand + persist localStorage cho auth state.

## Bước tiếp theo

1. Triển khai chi tiết UI cho Hợp đồng, Phúc lợi, Chấm công & Nghỉ phép (thay placeholder), theo đúng pattern của `features/personnel`.
2. Bổ sung test pytest cho các module còn lại (hiện personnel có thể test qua API thật, chưa có test tự động).
3. Cụ thể hóa luồng phê duyệt (Line Manager duyệt đơn nghỉ phép) và cảnh báo hết hạn hợp đồng tự động (job nền).
4. Chuẩn bị object storage cho file upload trước khi deploy hosting thật — xem `DEPLOYMENT.md` mục 3.
