# Deployment — HKMedi One

Ghi chú cấu hình để deploy lên hosting thật (không phải máy dev). Đọc file này TRƯỚC khi deploy lần đầu.

## 0. Cách đang deploy thật: VPS hosting 2 + 2 môi trường (dev, product)

Server: hosting **thứ 2** (`ssh hkmedi-vps`, xem CLAUDE.md mục "Server production/staging"). Hai môi trường chạy **cùng code, cùng image**, chỉ khác file `.env`:

| | dev | product |
|---|---|---|
| Tên miền | `dev.hkmedione.com` | `hkmedione.com` (`www` chuyển về) |
| Database | `hkmedi_dev` (user riêng) | `hkmedi_product` (user riêng) |
| Thư mục Google Drive | riêng | riêng |
| `SECRET_KEY`, mật khẩu DB, mật khẩu admin ban đầu | sinh riêng trên server | sinh riêng trên server |
| Dải cảnh báo "DEV" trên giao diện | có (đọc `APP_ENV` lúc chạy qua `GET /api/v1/meta`) | không |
| Script dữ liệu test (`seed_test_data.py`, `seed_documents.py`) | chạy được | bị chặn |
| `seed_training_essay.py` (dữ liệu thử Đào tạo) | bị chặn, chỉ local | bị chặn |

`SECRET_KEY` **bắt buộc khác nhau**: dùng chung thì token đăng nhập ở dev dùng được ở product.

**Trạng thái (2026-12-25):** cả 2 môi trường đang chạy, HTTPS Let's Encrypt (Caddy tự gia hạn), DNS ở AZDIGI (`ns1/ns2.azdigi.com`, bản ghi A `@`, `dev` + CNAME `www`, TTL 300). dev chạy image `main`, product chạy `sha-3334ce1`. Cả 2 DB đã seed theo yêu cầu: 14 nhóm tài liệu, 5 phòng ban, 6 chức danh (gọi riêng từng hàm trong `seed_company_data.py`); nhân sự do user tự nhập bằng Excel trên web. Không xóa chức danh CEO: xóa thì danh sách quyền trống = ai cũng xem được. Ngày 2026-12-26 cả 2 DB đã nhập 10 phòng ban, 70 chức danh (kèm Zei Level), 195 nhân sự từ file sao lưu của web nhân sự cũ (`scripts/seed_hr_backup.py`, `scripts/seed_position_levels.py`: cách chạy ở đầu mỗi file). **Không seed thêm** khi chưa được yêu cầu. Thư mục Drive: dev = `HKmediOne_DevLayer`, product = `HKmediOne_ProductionLayer`, máy dev local = thư mục riêng (không dùng chung với product). Backup DB cron 2h sáng, mã hóa rồi đưa lên Google Drive, giữ 14 ngày (mục "Sao lưu" bên dưới).

**Bố trí trên server** (`/opt/hkmedi`, chủ sở hữu `deploy`):
```
/opt/hkmedi/app/            git clone repo (chỉ dùng thư mục deploy/)
/opt/hkmedi/shared.env      mật khẩu root MySQL            (quyền 600)
/opt/hkmedi/dev/.env        cấu hình môi trường dev        (quyền 600)
/opt/hkmedi/product/.env    cấu hình môi trường product    (quyền 600)
/opt/hkmedi/backups/        backup.log + bản backup chưa gửi được lên Drive (bình thường không có)
```
- `deploy/docker-compose.shared.yml`: 1 MySQL (tinh chỉnh cho 2GB, không mở cổng ra ngoài) + Caddy (HTTPS tự động, cổng 80/443).
- `deploy/docker-compose.app.yml`: backend + frontend của **1** môi trường; chạy 2 lần với 2 file `.env` (project `hkmedi-dev`, `hkmedi-product`).
- `deploy/Caddyfile`: `/api/*` → backend, còn lại → frontend của đúng môi trường (cùng tên miền → frontend gọi API bằng đường dẫn tương đối, image frontend dùng chung).

**Quy trình đưa code lên:**
1. Push lên `main` → GitHub Actions (`.github/workflows/build-images.yml`) build image `ghcr.io/quytitans/hkmedi-backend|frontend` tag `main` và `sha-xxxxxxx`. Không build trên VPS (2GB RAM không đủ build frontend).
2. `ssh hkmedi-vps '/opt/hkmedi/app/deploy/deploy.sh dev'` → thử ở `dev.hkmedione.com`.
3. Ổn thì gắn tag git `v1.x.y`, đợi Actions build, rồi `deploy.sh product v1.x.y` (tự backup DB product trước khi deploy).
4. Quay lại bản trước: `deploy.sh product <tag cũ>`.

File trong `deploy/` (compose, Caddyfile, script) lấy từ `/opt/hkmedi/app`, `deploy.sh` **không** tự cập nhật: nếu commit có sửa `deploy/` thì chạy `ssh hkmedi-vps 'git -C /opt/hkmedi/app pull --ff-only'` trước.

**Truyền `.env` lên server an toàn** (secret không đi qua git, image hay khung chat):
- `SECRET_KEY`, mật khẩu MySQL, mật khẩu admin ban đầu: **sinh ngay trên server** bằng `deploy/setup-env.sh <dev|product>` — không rời server.
- Giá trị `GOOGLE_*` từ máy dev: đẩy thẳng qua SSH (kênh đã mã hóa), không in ra màn hình. Ví dụ chép 3 dòng OAuth từ `.env` máy dev vào `.env` dev trên server:
  ```bash
  grep -E '^GOOGLE_OAUTH_(CLIENT_ID|CLIENT_SECRET|REFRESH_TOKEN)=' .env \
    | ssh hkmedi-vps 'f=/opt/hkmedi/dev/.env; tmp=$(mktemp); grep -vE "^GOOGLE_OAUTH_(CLIENT_ID|CLIENT_SECRET|REFRESH_TOKEN)=" $f > $tmp; cat >> $tmp; install -m 600 $tmp $f; rm $tmp'
  ```
  Đổi 1 giá trị không bí mật (vd thư mục Drive): `ssh hkmedi-vps "sed -i 's|^GOOGLE_DRIVE_FOLDER_ID=.*|GOOGLE_DRIVE_FOLDER_ID=<link>|' /opt/hkmedi/product/.env"`.
- Sau khi đổi `.env`: `deploy.sh <env>` (tạo lại container mới nạp giá trị), rồi kiểm tra Drive: `docker exec hkmedi-<env>-backend-1 python scripts/google_drive.py check`.
- Xem giá trị trên server (vd mật khẩu admin ban đầu): `ssh hkmedi-vps 'grep ADMIN_INITIAL_PASSWORD /opt/hkmedi/product/.env'` — chạy trong terminal của chính bạn, không dán kết quả vào chat.
- Giữ 1 bản sao `.env` product trong trình quản lý mật khẩu: file này không nằm trong backup DB, mất VPS cần nó để dựng lại.

**Sao lưu** (`deploy/backup.sh`, cron 2h sáng cả 2 môi trường + tự chạy trước mỗi lần deploy product):
- Dump MySQL → nén → mã hóa AES-256 bằng khóa công khai `deploy/backup-public.pem` → đưa lên Drive, thư mục riêng `HKmediOne_Backup` (app tự tạo, tách khỏi thư mục tài liệu) → kiểm tra md5 → **xóa bản trên server**. Bản trên Drive giữ 14 ngày, luôn chừa ít nhất 7 bản mới nhất mỗi môi trường (`apps/backend/scripts/drive_backup.py`).
- Drive lỗi: bản đã mã hóa ở lại `/opt/hkmedi/backups`, lần sau tự gửi lại; lỗi hiện trong Nhật ký lỗi của môi trường đó.
- **Khóa riêng** `hkmedi-backup-private-key.pem` do user giữ (trình quản lý mật khẩu), không có trên server, không vào git. **Mất khóa này là không mở được bản sao lưu nào.** Đổi khóa: sinh cặp mới, thay `backup-public.pem`, giữ khóa cũ tới khi bản cũ hết hạn.
- Không gồm: file tài liệu (đã nằm trên Drive), ảnh đại diện, file `.env`.
- Khôi phục (máy có khóa riêng): tải file `.enc` từ Drive về, rồi
  ```bash
  openssl cms -decrypt -binary -inform DER -in <file>.sql.gz.enc -inkey hkmedi-backup-private-key.pem -out backup.sql.gz
  ```
  Khôi phục vào **database tạm** để xem trước; chỉ ghi đè DB thật khi user đồng ý. File `.sql.gz` đã mở chứa CCCD, lương: dùng xong xóa ngay.

## 1. Danh sách biến môi trường

### Backend (`apps/backend`)

| Biến | Dev (local) | Production | Ghi chú |
| --- | --- | --- | --- |
| `DATABASE_URL` | `mysql+pymysql://hrm_user:...@db:3306/hrm_db` | connection string của MySQL managed (RDS, PlanetScale, Railway MySQL...) | Bắt buộc đổi. Không dùng container MySQL tự host cho production trừ khi tự quản lý backup/HA. |
| `SECRET_KEY` | sinh ngẫu nhiên, lưu trong `.env` (gitignored) | **secret khác**, lấy từ secret manager của hosting (Railway/Render/Fly Variables, AWS Secrets Manager...) | Không bao giờ dùng lại giá trị dev. Sinh bằng `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Đổi secret này sẽ vô hiệu hoá toàn bộ JWT đang phát hành. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 480 | tuỳ chính sách bảo mật (thường ngắn hơn, vd 60-120) | |
| `CORS_ORIGINS` | `http://localhost:5173` | domain thật của frontend, vd `https://hr.zeigroup.com` (nhiều domain cách nhau bởi dấu phẩy) | Sai giá trị này = frontend gọi API bị chặn CORS. |
| `AVATAR_DIR` | `avatars` | volume bền vững | Chỉ chứa ảnh đại diện đã nén (vài KB/ảnh) - xem mục 3. |
| `GOOGLE_*` | xem README mục "Cấu hình Google Drive" | tài khoản/thư mục riêng cho production | Nơi lưu **mọi** file đính kèm (tài liệu văn bản ban hành, tài liệu/hợp đồng nhân sự). Nếu có reverse proxy, giới hạn body phải lớn hơn `DOCUMENT_MAX_SIZE_MB` (25) và timeout đủ dài cho upload. |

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

## 3. Lưu trữ file: Google Drive, không lưu trên server

**Quy tắc: không lưu file trên ổ đĩa server.** Mọi file đính kèm (tài liệu văn bản ban hành, tài liệu và hợp đồng nhân sự, bản PDF xem trước) nằm riêng tư trên Google Drive, tải qua API có kiểm tra quyền (mục 6). Backend không phục vụ file tĩnh nào (`/files/...` đã bỏ).

Ngoại lệ duy nhất: **ảnh đại diện** đã nén (vài KB/ảnh) lưu ở `AVATAR_DIR` (mặc định `avatars/`), không mở công khai, chỉ trả qua API có đăng nhập. Trên hosting kiểu container ephemeral, mount volume bền vững vào `AVATAR_DIR`, nếu không ảnh đại diện mất sau mỗi lần redeploy (người dùng tải lại ảnh, không mất dữ liệu khác).

Dữ liệu cũ từ trước khi chuyển sang Drive (bản ghi có `file_url` dạng `/files/...`, không có `drive_file_id`) coi như mất file: xem/tải báo "chưa có file trên Google Drive", admin upload lại.

## 4. Database schema: dùng Alembic migration, không dùng `create_all`

Schema được quản lý bằng Alembic (`apps/backend/alembic/versions/`). Quy trình deploy đúng:

1. Trước khi start server mới, chạy `alembic upgrade head` (một lần, không chạy song song nhiều instance cùng lúc để tránh migration lock conflict).
2. Nhiều hosting có khái niệm "release command"/"pre-deploy command" riêng biệt với "start command" — đặt `alembic upgrade head` vào đó, `uvicorn app.main:app` vào start command. Không nhét cả hai vào chung 1 lệnh như `docker-compose.yml` local đang làm (cách đó chỉ hợp lý khi chạy 1 instance duy nhất).
3. `scripts/seed.py` chỉ tạo tài khoản System Admin `admin` khi DB chưa có, mật khẩu = `ADMIN_INITIAL_PASSWORD` trong `.env` (server thiếu biến này thì dừng, không có mật khẩu mặc định trong code). Đổi mật khẩu sau ở Trang cá nhân.
4. Khi thay đổi model (`apps/backend/app/models/`), luôn sinh migration mới bằng `alembic revision --autogenerate -m "..."` và review file sinh ra trước khi commit — không sửa schema production bằng tay.

## 5. Checklist trước khi deploy lần đầu

- [ ] `SECRET_KEY` production khác dev, lưu trong secret manager của hosting.
- [ ] `DATABASE_URL` trỏ tới MySQL managed (không phải container tạm).
- [ ] `CORS_ORIGINS` là domain frontend thật (https).
- [ ] Frontend build với đúng `VITE_API_URL` production (build-arg, không phải env runtime).
- [ ] Google Drive production đã cấu hình (mục 6) - mọi file đính kèm lưu ở đó; mount volume bền vững cho `AVATAR_DIR` (mục 3).
- [ ] Chạy `alembic upgrade head` trước khi start server mới.
- [ ] `.env` có `ADMIN_INITIAL_PASSWORD` và `DEFAULT_ACCOUNT_PASSWORD` (không commit).
- [ ] Google Drive: làm hết mục 6, `scripts/google_drive.py check` báo OK cả 3 dòng trên server production.
- [ ] Không có tài khoản test của `seed_test_data.py` (email `@zeigroup.test`) (mục 8).
- [ ] Frontend chạy bằng bản build (`apps/frontend/Dockerfile`), không chạy `npm run dev`: bản dev có nút "đổi tài khoản" đăng nhập nhanh không cần mật khẩu.
- [ ] Không mở Adminer (8080) và MySQL (3306) ra internet; không dùng `docker-compose.yml` của dev để chạy production (đang bật `--reload` và mount code).
- [ ] Có cơ chế backup định kỳ cho MySQL (yêu cầu phi chức năng 4.2 trong SRS).

## 6. Google Drive (Tài liệu văn bản ban hành)

Cách lấy từng giá trị: README mục "Cấu hình Google Drive". Phần dưới là những điểm dễ vướng khi lên production.

**Biến cần đặt trên hosting** (trong secret manager, không commit): `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`. Giá trị không cần dấu `""`. Đổi biến xong phải tạo lại container (`docker compose up -d backend` hoặc redeploy), `restart` không nạp lại.

**App Google đã publish (*In production*) ngày 26/12/2026**, cả 3 môi trường (local, dev, product) dùng chung 1 refresh token **không giới hạn thời gian**; `python scripts/google_drive.py check` in ra hạn của token. Đừng bấm *Back to testing*: ở chế độ *Testing* token hết hạn sau 7 ngày. Token vẫn mất hiệu lực nếu gỡ quyền app trong tài khoản Google hoặc 6 tháng không dùng. Các bước đã làm, để làm lại khi cần:
1. **Google Auth Platform → Branding**: Application home page = `https://hkmedione.com/about.html`, Privacy policy link = `https://hkmedione.com/privacy.html`, Authorized domains = `hkmedione.com` → Save. (Hai ô link trống ngày 22/12, nhiều khả năng là lý do nút *Publish app* bị khóa.) Hai trang này là file tĩnh tiếng Anh ở `apps/frontend/public/`; đổi cách app lưu dữ liệu hay dùng Google Drive thì phải sửa `privacy.html` cho khớp.
2. **Audience → Publish app**, trạng thái chuyển thành *In production*.
3. Chạy lại `auth` để lấy refresh token mới, vì token cấp lúc *Testing* vẫn hết hạn.

**Lấy token cho server:** lệnh `auth` cần trình duyệt và dán địa chỉ `localhost:8765`, nên chạy trên máy dev rồi chép token sang biến môi trường của hosting, token được ghi vào `apps/backend/secrets/google_token.env` (không in ra màn hình, không vào git), chép xong thì xóa file. Sau đó chạy `python scripts/google_drive.py check` ngay trên server.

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
- **Ảnh đại diện nhân viên lưu trên đĩa server** (`AVATAR_DIR`, mặc định `apps/backend/avatars/`, vài KB/ảnh, không mở công khai): cần volume bền vững (mục 3), không có trong git. Đây là file duy nhất lưu trên server.
- **Chưa có nhật ký xóa vĩnh viễn:** xóa xong không tra được ai xóa, lúc nào.
- **Các trang upload, Lưu trữ và hộp cảnh báo xóa chưa được thử trên màn hình điện thoại.**

## 8. Nếu mang dữ liệu từ máy dev lên

- Không cần chép file: mọi file nằm trên Google Drive. Bản ghi cũ trỏ tới `apps/backend/uploads/` (trước khi chuyển sang Drive) không còn mở được, cần upload lại. Ảnh đại diện (`apps/backend/avatars/`) không đi theo database - người dùng tải lại.
- Dữ liệu ở máy dev là dữ liệu mẫu. Nếu bắt đầu sạch: chạy `alembic upgrade head`, seed admin, rồi tạo nhóm nghiệp vụ trong app. Nhóm mới có sẵn danh mục "Khác"; admin thêm danh mục khác bằng nút **Danh mục** trong trang của nhóm.
- **Không chạy `seed_test_data.py` trên production:** script tạo các tài khoản test có mật khẩu chung đã công khai trong README. Nếu chuyển database từ dev lên thì phải xóa hoặc khóa các tài khoản `@zeigroup.test` và đổi mật khẩu `admin`.
- Migration `bcc0e0297882`, `a64c26265eae` và `e6a6c0bbbb05` (tách danh mục theo từng nhóm: mỗi nhóm được chép đủ danh mục dùng chung cũ + "Khác") chạy tự động cùng `alembic upgrade head`. Backup database trước khi chạy trên database đã có dữ liệu.

## 9. Cấu hình phân quyền mặc định (đã seed sẵn, không phải làm tay)

**Quy tắc chung (user chốt): mọi chỗ có nút Phân quyền mặc định = System Admin + chức danh CEO.** System Admin vốn luôn có mọi quyền; mọi người khác (kể cả HR) phải được admin cấp thêm bằng nút **Phân quyền** ở từng trang hoặc ở trang **Quản lý phân quyền** (`/admin/access`).

| Đối tượng | Mặc định | Seed / định nghĩa ở đâu |
|---|---|---|
| Mọi chức năng chính ở trang chủ (`MODULE_KEYS`: hồ sơ nhân sự, phúc lợi, chấm công, tài sản, đào tạo, gửi yêu cầu phát triển) | **System Admin + CEO** | `scripts/seed_access_defaults.py` |
| Tài liệu văn bản ban hành ở trang chủ (`OPEN_MODULE_KEYS`) | **Ai đăng nhập cũng vào được**, không có nút Phân quyền; chặn ở từng nhóm / tài liệu bên trong | `app/common/access.py` (cấu hình cũ trong DB bị bỏ qua) |
| Quyền phụ (`SUB_PERMISSION_KEYS`): upload / xem Lưu trữ tài liệu; xem Lưu trữ đề thi (`training-archive`, DB cũ được cấp bởi migration `a3b5c7d9e1f2`); xem chi tiết / file đính kèm / xuất Excel hồ sơ nhân sự | **System Admin + CEO** | `scripts/seed_access_defaults.py` |
| Mọi nhóm nghiệp vụ Tài liệu văn bản ban hành (cả nhóm tạo mới) | **System Admin + CEO** | Seed: `scripts/seed_access_defaults.py`; nhóm tạo mới: `create_group` |
| Từng tài liệu trong nhóm | Theo nhóm (không giới hạn thêm), không khóa | Mặc định của bảng `issued_document_positions` / `issued_document_users` |
| Chức danh **CEO** | Tự tạo nếu DB chưa có (cấp duyệt CEO) | `scripts/seed_access_defaults.py` (và migration `3bf8d380c260` cũ) |
| Mật khẩu tài khoản mới tạo | Không ghi ở đây (repo công khai), bắt đổi ở lần đăng nhập đầu | `DEFAULT_ACCOUNT_PASSWORD` trong `.env` của từng môi trường. Đổi giá trị xong: deploy lại, rồi chạy `scripts/rotate_default_password.py` cho tài khoản còn dùng mật khẩu cũ |

Bảng mặc định duy nhất: `DEFAULT_POSITION_TITLES` (`app/common/access.py`) - nút **Reset về mặc định** ở mọi popup và file seed cùng đọc bảng này.

**Seed:**
- DB mới: `scripts/seed.py` (backend tự chạy khi khởi động) lần đầu tạo tài khoản admin sẽ gọi `seed_access_defaults` - không phải chạy tay.
- DB đã có dữ liệu: `docker compose exec backend python scripts/seed_access_defaults.py` chỉ điền chỗ **chưa** cấu hình (không đè cấu hình admin đã đặt); thêm `--reset-all` để đưa **tất cả** về mặc định (ghi đè cả Chặn tất cả - backup DB trước).

Lưu ý:
- Danh sách **trống** vẫn mang nghĩa cũ: tất cả mọi người (riêng `ADMIN_DEFAULT_KEYS`, `personnel` và `training`: chỉ System Admin). Trống chỉ xảy ra khi admin chủ động bỏ hết lựa chọn rồi lưu.
- Đào tạo nội bộ: danh sách là người **quản lý**; mọi người khác vẫn vào được và chỉ thấy đề thi được giao.
- Mặc định gắn theo **chức danh** CEO, không theo tài khoản: nhân sự được gán chức danh CEO (tài khoản đã liên kết hồ sơ) thì có quyền. Đổi tên chức danh CEO thì quyền đã gán vẫn giữ (gắn theo id), nhưng Reset / nhóm mới / seed sẽ tìm theo tên "CEO" (seed tạo chức danh mới nếu không thấy).


## Seed dữ liệu thật của công ty

`apps/backend/seed_data/` dựng từ Google Sheet danh sách nhân sự: `departments.json`, `positions.json`, `document_groups.json` (có trong git) và `employees.json` (hồ sơ + danh sách file đính kèm). `employees.json` chứa CCCD, số tài khoản, địa chỉ nên **không có trong git và image**: chép tay vào máy cần seed qua kênh riêng tư.

```bash
docker compose exec backend python scripts/seed_company_data.py               # phòng ban, chức danh, nhân sự, nhóm tài liệu, file
docker compose exec backend python scripts/seed_company_data.py --skip-files  # không đụng Google Drive
```

- Chạy sau khi backend đã khởi động lần đầu (migration + `scripts/seed.py`). Chạy lại được: phòng ban được đổi tên theo file seed (khớp theo mã), các dữ liệu khác đã có thì không ghi đè.
- File đính kèm được sao chép từ Drive của HR sang thư mục riêng tư của app; tài khoản Drive của app phải đọc được file gốc.
- Hai DB dùng chung 1 `GOOGLE_DRIVE_FOLDER_ID` sẽ dùng chung file: xóa file ở DB này thì DB kia mất theo. Production nên có thư mục Drive riêng.
- Tài khoản của nhân viên dùng mật khẩu mặc định chung, bắt buộc đổi ở lần đăng nhập đầu.
