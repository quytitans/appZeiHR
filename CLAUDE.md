# CLAUDE.md — HKMedi One

Hướng dẫn cho Claude Code khi mở project này trên **bất kỳ máy nào** (kể cả sau khi `git clone`/`git pull` lần đầu trên máy mới). Đọc file này trước khi làm gì khác trong repo.

## Project là gì

**HKMedi One** — nền tảng web gom các chức năng nội bộ dùng chung cho toàn công ty (không riêng phòng ban nào), đặc tả tại [`srs_quan_ly_nhan_su.md`](srs_quan_ly_nhan_su.md) (mục 6 của file đó là "trạng thái triển khai hiện tại", luôn đọc mục đó trước để biết chính xác phần nào đã code, phần nào còn placeholder).

Stack: Python FastAPI + SQLAlchemy 2.0 + Alembic (backend) · MySQL 8 · React + TypeScript + Vite + Tailwind + TanStack Query + Zustand (frontend) · Docker Compose cho dev. Monorepo: `apps/backend/`, `apps/frontend/`.

**Không đổi stack này khi chưa hỏi user** — đã chốt qua thảo luận trước đó, không phải để tùy nghi.

## Cách làm việc với user (áp dụng ở MỌI máy — bộ nhớ Claude không đồng bộ giữa các máy)

- Trả lời tiếng Việt. User là người code duy nhất. Chất lượng mặc định: senior ở cả dữ liệu, backend, frontend; UI/UX chỉn chu (đủ trạng thái loading/rỗng/lỗi, responsive, focus ring...), không chỉ "chạy được".
- User hay gửi yêu cầu mới / sửa yêu cầu **giữa lúc đang làm**: coi là spec chính thức, làm luôn, không lập kế hoạch lại từ đầu.
- **Secret** (`.env`, refresh token Google, mật khẩu): không bao giờ đề nghị hay nhận dán qua chat (tin nhắn không xóa được thật). Chuyển từ file `.env` máy dev lên server qua SSH, không in giá trị (DEPLOYMENT.md mục 0). Cần cho user xem 1 secret (vd mật khẩu admin): user tự chạy lệnh trong terminal của họ, hoặc ghi thẳng ra file trên máy họ.
- **Server** (`ssh hkmedi-vps`): việc thường (deploy dev, kiểm tra, xem log) thì làm rồi báo; việc xóa dữ liệu, đổi bảo mật, deploy product thì hỏi trước. **Không seed dữ liệu lên dev/product** khi user chưa yêu cầu (hiện 2 DB chỉ có `admin`). Quy trình deploy: DEPLOYMENT.md mục 0.
- User báo "trình duyệt không thấy / không vào được" mà server đã kiểm tra đúng: sau 1–2 lần hướng dẫn xóa cache không hết thì **dừng đoán cache**, lấy bằng chứng trực tiếp (mã lỗi trên màn hình, DNS của chính mạng user: `nslookup <tên miền> <DNS của máy>`, `curl -v`). Từng gặp: mạng phát từ điện thoại giữ IP cũ của tên miền vài giờ sau khi đổi DNS.
- **Làm xong / fix xong 1 việc có đổi code** (đã kiểm tra): luôn kết thúc bằng 3 nút chọn (công cụ `AskUserQuestion`), không hỏi bằng chữ: (1) **Push code + deploy lên dev**; (2) **Push code + deploy lên dev và production**; (3) **Tiếp tục code local, chưa push** (không commit, không deploy, chờ yêu cầu tiếp). Bấm nút nào = đồng ý đúng các bước của nút đó cho lần đó (nút 2 gồm cả deploy product). Trong mô tả nút 2 ghi rõ product sẽ nhận thêm gì (commit còn chờ, migration). Nút 2: deploy dev trước, kiểm tra ổn mới lên product; dev lỗi thì dừng và báo.
- Lệnh có thể chạy lâu / cần mạng (pull image, build): bình thường; Docker Desktop hay bị tắt sau khi máy khởi động lại — thấy lỗi `dockerDesktopLinuxEngine` thì bật Docker Desktop rồi chạy lại.

## Git: 1 người code, nhiều máy — chỉ dùng `main`

User là người code duy nhất nhưng làm trên nhiều máy. Bộ nhớ (memory) của Claude nằm riêng từng máy, nên quy tắc phải ghi ở đây.
- **Không tạo nhánh riêng.** User nói "commit" / "push" = commit thẳng lên `main` rồi `git push origin main`, không hỏi lại. Ghi đè quy tắc mặc định "đang ở nhánh mặc định thì tạo nhánh trước".
- **Khi user bảo "pull code"** (bắt đầu làm ở 1 máy): `git fetch --all --prune` → báo nếu có nhánh nào trên remote chứa commit chưa nằm trong `main` (đã từng mất code vì code nằm ở nhánh `feature/...`) → `git pull` → `docker compose up -d --build` (tự chạy migration, cài lại thư viện nếu requirements/package.json đổi). **Nếu `package.json` đổi** thì phải thêm `--renew-anon-volumes` (hoặc chạy `docker compose up -d --build --renew-anon-volumes frontend`): `node_modules` của frontend nằm trên volume ẩn danh, Compose giữ lại bản cũ khi tạo lại container → Vite báo `Failed to resolve import "<thư viện mới>"` dù image đã build lại.
- **Khi commit/push** (trước khi rời máy): kiểm tra không còn file chưa commit và `main` không đi trước `origin/main`.
- **Trước khi đổi model / tạo migration:** pull trước, tránh 2 máy cùng sinh migration từ 1 gốc (Alembic báo nhiều head; nếu đã xảy ra thì `alembic merge`).
- Trên Windows, commit message có tiếng Việt/dấu ngoặc kép: viết ra file rồi `git commit -F <file>` (Bash heredoc). PowerShell 5.1 làm vỡ chuỗi khi truyền cho git.
- **Không đi theo git, mỗi máy tự có:** `.env` (secret, gồm bộ `GOOGLE_*`), dữ liệu MySQL, `apps/backend/seed_data/employees.json` (CCCD, ngân hàng của nhân sự - **repo GitHub đang công khai, không bao giờ commit**, chép tay giữa các máy), thư mục ảnh đại diện `apps/backend/avatars/`. Đừng coi dữ liệu nhập ở máy dev này là sẽ có ở máy khác.

## Server production/staging: hosting THỨ 2 (không nhầm với hosting 1)

User có 2 hosting. **HKMedi One chỉ chạy trên hosting thứ 2**: AZDIGI "Pro Platinum VPS - 2", hostname `srv1.hkmedi.one` (IP: xem trang quản lý AZDIGI — KHÔNG ghi IP vào repo vì repo công khai), Ubuntu 24.04 x86_64, 2 core / 2GB RAM / 20GB SSD, KVM. Hosting thứ 1 phục vụ app khác của user — **không bao giờ kết nối, sửa hay deploy gì lên đó từ project này**.

- Kết nối: `ssh hkmedi-vps` (alias trong `~/.ssh/config` của từng máy dev, user `deploy`, key riêng `~/.ssh/hkmedi_vps`, `IdentitiesOnly yes`). Trước khi thao tác: kiểm tra `hostname -f` = `srv1.hkmedi.one`.
- Đã khóa (2026-12-25): chỉ đăng nhập bằng SSH key, **không cho root qua SSH, không cho mật khẩu**; user `deploy` có sudo không cần mật khẩu + thuộc nhóm `docker`; ufw chỉ mở 22/80/443; fail2ban cho sshd; tự cài bản vá bảo mật; swap 2GB; múi giờ Asia/Ho_Chi_Minh; Docker + Compose plugin, log container giới hạn 10MB x 3.
- Đường dự phòng khi mất SSH: **Console web trên trang AZDIGI**, đăng nhập `root` bằng mật khẩu root (user giữ). Console gõ tay, không dán được; tắt bộ gõ tiếng Việt khi gõ mật khẩu.

**Máy dev mới (vd máy ở nhà) cần vào server — mỗi máy 1 key riêng, KHÔNG chép private key giữa các máy:**
1. Trên máy mới: `ssh-keygen -t ed25519 -N "" -C "hkmedi-deploy@<tên-máy>" -f ~/.ssh/hkmedi_vps`, rồi thêm vào `~/.ssh/config`:
   ```
   Host hkmedi-vps
       HostName <IP của VPS-2, lấy trên trang AZDIGI>
       User deploy
       IdentityFile ~/.ssh/hkmedi_vps
       IdentitiesOnly yes
       ServerAliveInterval 30
   ```
2. Đưa **public key** (`~/.ssh/hkmedi_vps.pub`, an toàn để chia sẻ) lên server, chọn 1 trong 2:
   - Nhờ Claude ở một máy đã vào được: dán dòng public key, chạy `ssh hkmedi-vps 'echo "<public key>" >> ~/.ssh/authorized_keys'`.
   - Hoặc Console web AZDIGI (root): `echo "<public key>" >> /home/deploy/.ssh/authorized_keys`.
3. Kiểm tra: `ssh hkmedi-vps 'hostname -f'` ra `srv1.hkmedi.one`.
- Thu hồi 1 máy: xóa dòng có comment `hkmedi-deploy@<tên-máy>` trong `/home/deploy/.ssh/authorized_keys`.

## Khôi phục môi trường dev trên máy mới (làm theo đúng thứ tự)

### 1. Kiểm tra Docker
```bash
docker --version && docker compose version
docker info   # nếu lỗi "cannot connect to daemon" -> Docker Desktop cài rồi nhưng chưa chạy, mở app Docker Desktop lên, đợi ~10-20s rồi thử lại docker info
```
Nếu `docker --version` báo không tìm thấy lệnh → Docker Desktop chưa cài trên máy này, cần cài trước (không tự ý cài mà không hỏi user nếu đây là máy lạ/không phải máy cá nhân của họ).

### 2. Tạo file `.env` gốc (KHÔNG có trong git — chứa secret)
```bash
cp .env.example .env
```
Sau đó sinh secret MỚI cho máy này, không copy secret từ máy khác/tài liệu cũ:
```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"   # -> SECRET_KEY
python -c "import secrets; print(secrets.token_urlsafe(24))"   # -> MYSQL_ROOT_PASSWORD
python -c "import secrets; print(secrets.token_urlsafe(24))"   # -> MYSQL_PASSWORD (nhớ sửa DATABASE_URL cho khớp password mới)
```
Điền các giá trị này vào `.env`. Thêm (máy dev chạy local):
- `DEFAULT_ACCOUNT_PASSWORD` (mật khẩu ban đầu của nhân viên mới) và `ADMIN_INITIAL_PASSWORD`: user tự điền vào `.env`. **Repo công khai: không bao giờ ghi mật khẩu mặc định vào code, tài liệu, commit message.**
- `VITE_API_URL=http://localhost:<BACKEND_PORT>/api/v1` — **bắt buộc ở local**. Để trống thì frontend gọi `/api/v1` tương đối (chỉ đúng trên server, nơi Caddy chuyển `/api` sang backend); ở local sẽ gọi nhầm vào cổng Vite.
- `APP_ENV` để trống (= `local`).
- Bộ `GOOGLE_OAUTH_*`: user chép từ trình quản lý mật khẩu / file `.env` máy khác **vào file `.env`** (không dán qua chat). `GOOGLE_DRIVE_FOLDER_ID` của máy dev = thư mục **HKmediOne_LocalLayer** (hỏi user link) — **không bao giờ** dùng thư mục của dev/product trên server (HKmediOne_DevLayer / HKmediOne_ProductionLayer): 2 DB dùng chung 1 thư mục có thể dùng chung file, xóa ở local là mất file thật. Kiểm tra: `docker compose exec backend python scripts/google_drive.py check`.
- `apps/backend/seed_data/employees.json` (dữ liệu nhân sự thật, không có trong git) chỉ cần khi chạy `seed_company_data.py` — user tự chép tay nếu cần.

### 3. Kiểm tra xung đột cổng TRƯỚC khi `docker compose up`
Máy dev có thể đã chạy sẵn project Docker khác chiếm cổng 8000/5173/3306/8080. Kiểm tra:
```bash
docker ps -a --format "table {{.Names}}\t{{.Ports}}\t{{.Status}}"
```
Nếu cổng nào trong `BACKEND_PORT` (mặc định 8000), `FRONTEND_PORT` (5173), `MYSQL_PORT` (3306) bị chiếm bởi container **không thuộc project này**, đổi cổng trong `.env` (ví dụ đã từng gặp trên máy dev đầu tiên: cổng 8000 bị 1 project khác chiếm → phải đổi `BACKEND_PORT=8001` và sửa `VITE_API_URL=http://localhost:8001/api/v1` cho khớp). Không bao giờ dừng/xoá container của project khác để giải phóng cổng — luôn đổi cổng của project này thay vào đó.

### 4. Dựng stack
```bash
docker compose up -d --build
```
Lệnh `command` của service `backend` trong `docker-compose.yml` tự chạy `alembic upgrade head` (tạo schema từ migration có sẵn trong `apps/backend/alembic/versions/`) rồi `python scripts/seed.py` (tạo tài khoản admin mặc định nếu chưa có) trước khi start `uvicorn`.

### 5. Xác minh
```bash
docker compose ps                         # cả 4 service (db, adminer, backend, frontend) phải "Up"
curl http://localhost:8000/health         # (hoặc BACKEND_PORT đã đổi) -> {"status":"ok"}
```
Mở trình duyệt: frontend ở `http://localhost:5173` (hoặc `FRONTEND_PORT` đã đổi). Đăng nhập bằng tài khoản seed mặc định:
```
Tài khoản: admin
Mật khẩu:  giá trị ADMIN_INITIAL_PASSWORD trong .env lúc tạo DB lần đầu (để trống thì xem log backend lần đầu)
```

## Lỗi đã từng gặp khi setup — đừng debug lại từ đầu, kiểm tra các fix này còn nguyên vẹn không

Nếu `docker compose up` build xong nhưng backend crash/loop, thứ tự nghi ngờ đầu tiên:

1. **`ValueError: password cannot be longer than 72 bytes`** khi hash password → `passlib` 1.7.4 xung khắc `bcrypt>=4.1`. Fix đã áp dụng: `apps/backend/requirements.txt` phải có dòng `bcrypt==4.0.1` ghim riêng (không dùng `passlib[bcrypt]` không ghim version). Nếu ai đó nâng cấp requirements.txt và xoá dòng ghim này, lỗi sẽ quay lại.
2. **`ImportError: email-validator is not installed`** → Pydantic `EmailStr` cần gói riêng. Fix: `email-validator==2.2.0` phải có trong `requirements.txt`.
3. **`sqlalchemy.exc.InvalidRequestError: ... failed to locate a name ('Employee')`** khi chạy `scripts/seed.py` riêng lẻ → script phải import `app.db.base` (nạp toàn bộ model registry) trước khi query, không chỉ import `app.models.user`. Đã fix trong `scripts/seed.py`, giữ nguyên comment giải thích ở đó.

Nếu 1 trong 3 lỗi trên xuất hiện lại, đó là do requirements.txt hoặc seed.py bị sửa lệch khỏi state đã fix — không phải bug môi trường mới, sửa lại đúng như 3 điểm trên.

## Chạy không dùng Docker (khi cần debug riêng backend/frontend)

Xem [README.md](README.md) mục "Chạy thủ công". Lưu ý: file đính kèm nằm trên Google Drive, máy chưa cấu hình `GOOGLE_*` thì không xem/upload file được — bình thường, các phần khác vẫn chạy.

## Nguyên tắc thiết kế: admin cấu hình ngay tại màn tương ứng

User chốt hướng thiết kế: **System Admin (`ACCESS_ADMIN_ROLES`) có quyền cấu hình và phân quyền tối cao, và thực hiện ngay trong màn của chức năng đó** — không gom vào trang quản trị/“Master Data” riêng.
- Dữ liệu cấu hình của 1 chức năng (danh mục, phòng ban, chức danh...) = nút chỉ admin thấy, đặt trong màn đó, mở popup/modal quản lý. Ví dụ: ô lọc danh mục trong trang nhóm tài liệu (thêm, sửa, xóa ngay trong danh sách); nút **Phòng ban & chức danh** trong Hồ sơ nhân sự (thay cho trang `/master-data` cũ, link cũ tự chuyển về `/personnel`).
- Người không phải admin: nút **không hiển thị** (không hiện mờ), API ghi trả 403 qua `require_roles(*ACCESS_ADMIN_ROLES)`; API đọc dùng chung (dropdown) vẫn mở.
- Phân quyền xem dùng mẫu ở mục "Phân quyền xem theo phòng ban / chức danh / Zei Level / tài khoản" bên dưới.

## Lưu trữ file: KHÔNG lưu trên server

User chốt: **mọi file đính kèm lưu trên Google Drive**, không ghi file lên ổ đĩa server, không phục vụ file tĩnh (`/files/...` đã bỏ). Ngoại lệ duy nhất user đã duyệt: **ảnh đại diện đã nén** (`app/common/images.py`, `AVATAR_DIR`, chỉ trả qua API có đăng nhập).
- Chức năng mới có file (hợp đồng, đính kèm đơn nghỉ...): dùng `app/modules/documents/files.py` (`validate_upload`, `upload_to_drive`, `download_response`, `serve_preview`, `delete_stored`), lưu `drive_file_id`, tải qua endpoint có kiểm tra quyền.
- Xuất file (Excel...) tạo trong bộ nhớ (`BytesIO`), không ghi ra đĩa. Script seed cũng không ghi file ra đĩa.
- Bản ghi cũ không có `drive_file_id` = mất file: tải/xem trả 404, admin upload lại.
- **Ảnh minh họa của Gửi yêu cầu phát triển** (`dev_request_images`, tối đa 2 ảnh, nén JPEG bằng `compress_photo`): admin chuyển "Đã xử lý" hoặc người gửi xóa đề xuất = ảnh bị xóa **vĩnh viễn** trên Drive (user chốt). Drive xóa xong mới ghi DB; Drive lỗi thì giữ nguyên trạng thái và báo lỗi. "Từ chối" vẫn giữ ảnh.
- **Xem nhanh PDF** (`PdfViewer`, pdf.js) dùng chung cho Tài liệu ban hành và hồ sơ nhân sự. Bản chạy thật khác bản dev: nginx trả sai kiểu file `.mjs` nên trình duyệt chặn worker (đã từng làm hỏng xem nhanh trên cả dev và product, local vẫn chạy). `vite.config.ts` xuất worker ra `.js` và chép bộ giải mã/font vào `/assets/pdfjs-<phiên bản>/`. Đổi pdf.js, Vite hay `nginx.conf` thì phải thử xem PDF trên **image production** (`apps/frontend/Dockerfile`), không chỉ local.

## Đào tạo nội bộ: quy tắc kỳ khảo sát / đề thi (user chốt)

- **Kỳ khảo sát** giữ mọi cấu hình thi (người thi, trạng thái, hạn, thi lại, số phút, % đạt); **đề chỉ tạo trong 1 kỳ** và chỉ còn tên, số câu, câu hỏi, điểm. Mỗi lượt thi máy chủ giao ngẫu nhiên 1 đề sẵn sàng (đủ câu + đủ điểm) của kỳ; thi lại ưu tiên đề chưa làm, hết thì quay vòng (tránh đề vừa làm). Kết quả tính theo kỳ, lấy lượt % cao nhất; cả người thi lẫn người quản lý có nút xem lịch sử các lần thi (`AttemptHistoryModal`). Bảng kỳ và bảng đề: chọn 10 / 20 / 30 / 50 dòng mỗi trang.
- **Kỳ đánh giá thực hành** (`kind = practice`, `practice_router.py`, trang `/training/practice/:id`): checklist tiêu chí, mỗi tiêu chí có điểm (đạt tiêu chí = đủ điểm), % đạt, danh mục; không có đề / người thi / hạn. Công khai rồi mới chấm (`/training/practice/:id/evaluate`): chọn tài khoản hoặc nhập tay họ tên + cơ sở. Chấm nhiều lần lấy lần tốt nhất; đã có lượt chấm thì khóa tiêu chí, điểm, % đạt. Dòng kỳ thực hành trong bảng kỳ tô nền `brand-50` + vạch trái navy.
- Kỳ thực hành có **danh mục riêng** (`practice_categories`, tách khỏi danh mục câu hỏi, user chốt), thêm / đổi tên / xóa ngay trong ô chọn danh mục (`ManagedCategorySelect`); xóa thì kỳ chuyển về "Khác". Bộ lọc danh mục ở bảng kỳ chia 2 nhóm (lý thuyết / thực hành).
- Bảng kỳ, bảng đề (ngày tạo) và Kết quả đánh giá (ngày thực hiện) có lọc ngày, **mặc định tháng hiện tại** (`features/training/monthRange.ts`; trên URL không có tham số = tháng này, bỏ trống = `all`). Có nút "Tháng này" và "Xem tất cả thời gian".
- Thẻ Kết quả đánh giá phải ghi đủ: danh mục, đối tượng (chức danh / cơ sở của người trong kỳ), **ngày thực hiện = lần đầu bấm Công khai** (`exam_surveys.published_at`).
- File mẫu nhập câu hỏi có trang **Hướng dẫn** (đầu tiên, cho cả người và AI đọc); bộ đọc lấy trang tên "Câu hỏi". Đổi quy tắc nhập thì sửa cả trang Hướng dẫn (`_guide_sheet` trong `training/service.py`).
- Xóa kỳ / đề = chuyển vào **Lưu trữ**, không xóa thật. Đề **đã có người thi thì khóa câu hỏi, điểm** (nhân bản nếu cần đổi), kỳ đã có người thi thì khóa số phút, % đạt, thi lại. Mọi API sửa đề phải qua `lock_exam`, sửa kỳ qua `lock_survey`.
- **Khóa kỳ** (`is_closed`, nút ổ khóa trên từng dòng, user chốt): System Admin, CEO, người tạo bấm được. Đang khóa thì không ai bắt đầu thi / thi lại (kỳ thực hành: không chấm thêm), người đang làm dở được làm nốt, kết quả đã có vẫn xem được. Độc lập với Công khai / Bản nháp; khác `is_locked` (khóa cấu hình vì đã có người thi). Khóa là tạm thời nên xem lại bài lúc khóa vẫn phải cảnh báo mất quyền thi lại (`review_ends_retake`).
- Kỳ cho **thi 1 lần hoặc thi lại**; mỗi lần thi xáo cả câu hỏi lẫn phương án. **Đã xem lại bài thì không thi lại được**, phải cảnh báo trước khi cho xem.
- Số lần rời màn hình chỉ để tham khảo, **không tự đánh trượt**.
- **Câu tự luận** (`QuestionType.ESSAY`): không có phương án, có gợi ý đáp án (`sample_answer`, người thi chỉ thấy khi xem lại bài đã chấm). Form tạo kỳ / thêm đề chọn **tỉ lệ tự luận / trắc nghiệm** (`essay_percent`), không liên quan độ khó: tự luận lấy ngẫu nhiên, số câu Dễ / TB / Khó chỉ chia cho phần trắc nghiệm (`essay_target`, `split_by_difficulty` trong `exam_service.py` và bản giống hệt ở `types/exam.ts`, sửa thì sửa cả 2). Thiếu tự luận thì bù trắc nghiệm, không bù ngược.
- **Nhắc chấm** (user chốt): ở trang Kết quả đánh giá chỉ nhắc trên thẻ của từng kỳ (viền vàng + nhãn "Cần chấm tự luận"), không có khung nhắc chung phía trên; ngoài trang Đào tạo nội bộ chỉ đổi thẻ Kết quả đánh giá sang nền vàng (`tone="gold"`).
- **Chấm tự luận bằng tay** ở Kết quả đánh giá, từng câu Đạt (đủ điểm) / Không đạt, chấm lại được. Chưa chấm hết: `ExamAttempt.passed = NULL` = **Chờ chấm** (`amber`), không hiện % như kết quả cuối, chưa xem lại bài được. Câu bỏ trống tự Không đạt. Mọi chỗ đọc `passed` phải xét đủ 3 giá trị.
- **Ai tạo người đó thấy** (user chốt): ngoài System Admin và CEO (`sees_all_surveys`), người quản lý chỉ thấy kỳ, đề, kết quả, việc chấm của **kỳ mình tạo**; id của người khác trả 404. API quản lý mới: danh sách / id trong body lọc bằng `survey_scope`, đường dẫn có `{survey_id}` / `{exam_id}` thì router gắn `require_visible_survey`. Người thi luôn thấy mọi kỳ mình tham gia và kết quả của chính mình.
- **Kết quả đánh giá có 2 cách xem:** Theo kỳ khảo sát (mặc định tháng này; xuất Excel, xóa = Lưu trữ, bộ lọc "Kỳ trong Lưu trữ" để xem lại) và Theo nhân sự (mặc định 01/01 - 31/12 năm nay; tick để xuất Excel, **không có xóa**). Cả 2 chọn 20 / 30 / 50 dòng mỗi trang.
- Thẻ của Kết quả đánh giá (cả 2 cách xem) dùng `ResultCard`: dải tiêu đề màu phẳng, thân trắng; đang mở thì dải navy + viền navy + dải chân "Hết kỳ". User đã chê nền gradient loang, đừng đưa lại. Mỗi kỳ có nút **Làm mới** (`SurveyRefreshButton`) chỉ tải lại kỳ đó, tiến trình hiện ngay trong nút, toast chỉ khi lỗi.
- **Trang Đào tạo nội bộ:** dưới tiêu đề là **Hướng dẫn sử dụng** (`TrainingGuide`, thu gọn được; đổi quy tắc thi thì sửa cả nội dung ở đây). **Mọi vai trò luôn có đủ 2 mục, kể cả khi trống** (user chốt; người quản lý thì nằm dưới cùng): trên là **Bài cần làm** (chưa làm / đang làm dở), dưới là **Các kỳ đã tham gia** (`MyHistory`: lý thuyết + thực hành, số liệu + bộ lọc).
- Dữ liệu thử ở local: `python scripts/seed_training_essay.py` (`--clean` để xóa), bị chặn ngoài local.

## Admin chính và các admin khác (user chốt)

- `admin` (`PRIMARY_ADMIN_USERNAME`, `app/models/user.py`) do user giữ: **không tài khoản nào khóa / xóa / đổi tên / đổi vai trò được**, chặn cả lúc ghi DB (event trên model `User`). Đừng gỡ chốt này.
- Admin khác (vd `AdminZei`) có đủ quyền System Admin, trừ quản lý admin. Mục **Quản lý admin** ở Trang cá nhân + API `/users/admins` chỉ admin chính dùng được (`require_primary_admin`). Không thêm API nào khác tạo hay đổi được vai trò `system_admin`.

## View By: admin xem thử với tư cách người khác (user chốt)

- Nút hình mắt cạnh Đăng xuất, **mọi admin đều có**. Chọn 1 tài khoản (thấy đúng như người đó), hoặc 1 phòng ban và/hoặc 1 chức danh / Zei Level (nhân viên giả định, id = 0, phần cá nhân trống). Không xem được với tư cách admin khác.
- **Chỉ để kiểm tra người đó thấy / dùng được chức năng gì, không phải để dùng app thay họ** (user chốt). Không cấp token của họ, không mở trang cá nhân / đổi mật khẩu (`_PERSONAL_PATHS`), không thao tác ghi nào. Đừng nới các chốt này; phần riêng tư mới của người dùng thì thêm vào `_PERSONAL_PATHS`.
- Cách chạy: frontend gửi header `X-View-As` kèm token của admin, `get_current_user` trả về người được xem (`app/common/view_as.py`) nên mọi quy tắc quyền tự đúng, **chức năng mới không phải làm gì thêm** miễn là API lấy người dùng qua `get_current_user`. Request ghi bị chặn 403 (giao diện chặn trước ở `api/client.ts`, kèm toast); GET có `db.commit()` thì không ghi thật. GET nào tạo thứ bên ngoài DB (file trên Drive) và phải lưu lại id thì dùng `commit_system(db)`; ghi dữ liệu theo người xem (vd lượt xem tài liệu) thì bỏ qua khi `is_view_as(db)`.
- Frontend: `lib/viewAs.ts` (sessionStorage, riêng từng tab; vào / thoát đều tải lại trang), `components/layout/ViewAs.tsx`. `authStore` trong tab đó trả `user` của người được xem, bản lưu của admin giữ nguyên.

## Nhật ký lỗi (`/admin/logs`, chỉ System Admin, thẻ "Quản trị" ở trang chủ)

User chốt: **mọi lỗi phải được ghi lại và nói rõ lỗi gì, ở đâu** - không được nuốt lỗi im lặng, không báo "có lỗi" chung chung. Bảng `system_logs`, ghi qua `app/common/system_log.py`.
- **Tự động, không phải làm gì:** lỗi 500 (kèm traceback, người dùng thấy mã lỗi để admin tra), `HTTPException` 4xx/5xx, 422, `logger.warning/error/exception` của module trong `app.`; frontend: lỗi văng ra ngoài, lỗi trong React Query, `ErrorBoundary`, rớt mạng (`api/client.ts` giữ lại, gửi khi có mạng).
- **Phải tự làm khi viết code mới:**
  - `except` mà không raise tiếp → `logger.exception(...)`. API trả 200 nhưng bên trong có phần lỗi / bị bỏ qua (nhập file, thao tác hàng loạt) → `system_log.record(...)` kèm `details`, `hint` (mẫu: `preview_employee_import`).
  - Hàm chạy trong `ThreadPoolExecutor` → bọc `system_log.in_worker(fn)` để log biết ai thao tác.
  - Frontend `catch` có thể gặp lỗi khác lỗi API → `reportError(err)` (`lib/errorReporter.ts`; lỗi API tự bỏ qua vì backend đã ghi). Câu báo lỗi lấy bằng `getErrorDetail`.
  - Phân hệ mới → thêm tiền tố đường dẫn vào `FEATURES` trong `system_log.py` (tên chức năng hiện trong nhật ký).
- Cố ý KHÔNG ghi: hết phiên đăng nhập (401), chưa có ảnh đại diện, bot dò đường dẫn lạ. Không ghi nội dung request; mật khẩu/token bị che; câu lỗi SQL không kèm dữ liệu (`hide_parameters`).
- Lỗi giống hệt trong 10 phút gộp thành 1 dòng (số lần). Giữ 6 tháng (`RETENTION_MONTHS`), luồng nền trong backend tự xóa tháng quá hạn đầu mỗi tháng (giờ VN).
- Trang này cố ý trình bày kiểu terminal (nền tối, monospace, góc vuông), user không muốn "mịn màng" như các trang khác.
- Lỗi khi backend chưa khởi động được (migration hỏng, sai `.env`) không vào được DB: xem `docker logs`.

## Tình trạng hệ thống (`/admin/status`, chỉ System Admin)

- User chốt: chỉ đo khi mở trang hoặc bấm **Làm mới**; **không lưu DB, không tự cập nhật ngầm**. Đừng thêm `refetchInterval` hay bảng lịch sử.
- Ngưỡng tốt / cần chú ý / kém: đầu file `app/modules/system_status/service.py` (riêng kết nối từ thiết bị ở `src/api/systemStatus.ts`). Số ổ đĩa, RAM, CPU là của cả VPS, dev và production dùng chung. Dung lượng Drive là của cả tài khoản Google.

## Quy ước code khi thêm tính năng mới

- Backend: 1 phân hệ = 1 thư mục `app/modules/<domain>/` gồm `router.py` + `schemas.py` (+ `service.py` nếu có logic đáng tách riêng — xem `app/modules/personnel/` làm mẫu đầy đủ nhất). RBAC qua `require_roles(...)` trong `app/common/deps.py`, khớp 4 vai trò ở SRS mục 2.1.
- Frontend: 1 phân hệ = 1 thư mục `src/features/<domain>/`, tái dùng component chung ở `src/components/ui/` (Button, Modal, Pagination, Icon...) thay vì viết lại. Xem `src/features/personnel/` làm mẫu tham chiếu (responsive table/card, debounced search, form modal, PDF viewer).
- **Thông báo kết quả thao tác = toast dùng chung** (user chốt, áp dụng mặc định mỗi khi được yêu cầu "hiện thông báo"): `import { toast } from "@/lib/toast"` rồi `toast.success("Đã lưu ...")` / `toast.error(getErrorDetail(err) ?? "Không ... được")` / `toast.warning(...)`. Hiện nổi ở cuối màn hình, trên cả Modal, tự ẩn (thành công 2,5s, lỗi 5s), rê chuột để giữ. `<Toaster />` đã gắn 1 lần ở `main.tsx` - không render thêm, không tự viết dải thông báo / state `notice` riêng trong trang. Ngoại lệ: lỗi kiểm tra dữ liệu của form (sai định dạng, thiếu trường) vẫn hiện ngay cạnh ô nhập. Đang dùng ở: Gửi yêu cầu phát triển (copy link, gửi / xóa / từ chối), đổi mật khẩu.
- **Trường bắt buộc của hồ sơ nhân sự** (user chốt: Phòng ban, Họ tên, Chức danh, Zei Level, Giới tính, Ngày sinh, SĐT, CCCD, Quê quán/Địa chỉ): quy tắc nằm ở `check_required_field` (`personnel/schemas.py`) và `features/personnel/employeeValidation.ts`, sửa thì sửa cả 2. Form khác cần báo lỗi từng ô thì theo mẫu `useEmployeeFormValidation` (lỗi dưới ô, bấm Lưu đưa tới ô sai đầu tiên).
- **Chọn nhiều dòng để thao tác hàng loạt** (cột ô tick): frontend dùng `useRowSelection` (`hooks/`, chỉ tính dòng còn trong trang/bộ lọc hiện tại), `BulkActionBar` + `BulkButton` (`components/ui/`), `SelectAllCheckbox` / `RowCheckbox` (bản điện thoại: `RowCheckbox padded` + hàng "Chọn tất cả trong trang"). Backend nhận `BulkIdsIn`, trả `BulkResultOut {done, skipped[{code, reason}]}`; mỗi dòng kiểm tra đúng như thao tác lẻ (dòng không làm được thì bỏ qua kèm lý do, không hủy cả lô), kết thúc bằng `bulk.finish(...)` để ghi nhật ký khi có dòng bị bỏ qua (`training/bulk.py`). Frontend báo bằng `reportBulk` (`features/training/bulkResult.ts`). Đang dùng ở Đào tạo nội bộ: câu hỏi (đổi danh mục / độ khó, xóa), kỳ (công khai, về nháp, xóa), đề (xóa), kết quả (xuất Excel các kỳ đã chọn, theo bộ lọc đang bật).
- **Hướng dẫn sử dụng** dưới tiêu đề trang chức năng: dùng `UsageGuide` (`components/ui/`): 4 bước + 3 lưu ý, mỗi vai trò 1 tab, chỉ hiện tab đúng quyền người xem; **luôn thu gọn khi vào trang**, nút mở nổi bật (user chốt). Đang có ở Đào tạo nội bộ (`TrainingGuide`) và Tài liệu văn bản ban hành (`DocumentsGuide`); đổi quy tắc của chức năng thì sửa cả nội dung hướng dẫn.
- **Danh mục thêm / sửa / xóa trong popup:** dùng `CategoryManagerModal` (`components/ui/`), xóa thì mục bên trong chuyển sang "Khác". Muốn sửa ngay trong ô chọn (form tạo/sửa 1 đối tượng): `ManagedCategorySelect` (cùng bộ API load/create/rename/remove). Làm **bộ lọc** kiêm quản lý danh mục: truyền `allLabel` + `canManage` (Tài liệu văn bản ban hành, user chốt: không có nút Danh mục riêng). **Nhập từ Excel:** đọc file bằng `app/common/excel.py` (mẫu gọn: `app/modules/training/service.py`).
- Chọn ngày: dùng `DateInput` (`components/ui/DateInput.tsx`, tiếng Việt dd/mm/yyyy, lịch T2..CN), không dùng `<input type="date">` (hiện theo ngôn ngữ trình duyệt).
- Màu sắc: chỉ dùng thang màu `brand-*` định nghĩa ở `apps/frontend/tailwind.config.js` — xem mục "Màu thương hiệu HKMedi" bên dưới. Không tự thêm màu khác cho các phân hệ mới.

## Điện thoại là ca dùng chính (áp dụng cho MỌI màn hình, kể cả màn mới)

User chốt: **luôn phải tính tới người dùng trên điện thoại có tiện không**, "responsive" xếp chồng 1 cột là chưa đạt. Làm màn nào cũng thiết kế bản điện thoại (< 640px, `sm`) riêng, dùng lại component có sẵn:
- **Danh sách chức năng / nhóm = lưới icon** 4 cột như màn hình điện thoại (`AppTile`; tên ngắn `shortTitle` trong `config/modules.ts`), không dùng thẻ to xếp 1 cột. Mô tả dài, ghim, phân quyền không nằm trên ô: đưa vào sheet quản lý (`ManageSheet`).
- **Đầu trang:** 1 nút chính + nút "⋯" (`ActionMenu`) chứa các thao tác còn lại. Mỗi dòng danh sách cũng vậy: chạm vào dòng = việc hay làm nhất, thao tác khác nằm trong "⋯" (cùng điều kiện quyền với bản máy tính).
- **Bộ lọc** thu sau `FilterButton` (hiện số bộ lọc đang bật), chỉ để ô tìm kiếm. Mục rỗng thì ẩn. Số liệu tổng gom 1 hàng nhỏ.
- Bảng → danh sách gọn (`md`, bảng nhiều cột thì `lg`). `Modal` tự thành bảng trượt từ dưới lên, nút chân chia đều. Form dài: ô ngắn xếp 2 cột, nút Lưu luôn nằm trong tầm tay.
- **Cỡ chữ** (user chốt chữ to hơn mặc định Tailwind ~11%): cả thang nằm ở `fontSize` trong `tailwind.config.js` (`2xs`, `xs`, `table`, `sm`, `base`...). Không viết `text-[13px]`. Tên người, tên file, tên kỳ trên điện thoại thì cho xuống dòng, đừng `truncate`. Bảng nhiều cột (kỳ, đề, nhân sự) từ `xl` mới hiện dạng bảng.
- Trang có nhiều thẻ thì dùng `FeatureCard compact` (thấp bằng nửa thẻ thường, vd nhóm tài liệu).
- Vùng chạm từ 40px. Chữ trong ô nhập 16px (đã đặt chung ở `index.css`, nhỏ hơn thì iPhone tự phóng to). Không để chức năng nào chỉ dùng được bằng rê chuột. Số điện thoại là link `tel:`.
- **Trước khi báo xong:** xem thật ở 360 và 390px (cả popup, menu, bộ lọc đang mở), không tràn ngang; rồi xem lại 768 và 1280px.

## Màu thương hiệu HKMedi (bộ nhận diện chính thức — follow chặt)

| Vai trò (theo bộ nhận diện) | Mã | Token trong app | Dùng cho |
|---|---|---|---|
| Màu chính — nền | `#F3F7FF` | `brand-50` | Nền trang (`PageShell`, `body`), đầu bảng (`bg-brand-50/70`), nền icon chip/badge nhạt |
| Màu chính — nền | `#FFFFFF` | `white` | Thẻ, bảng, popup, header, footer |
| Màu phụ — chữ/nhấn | `#21408F` (navy) | `brand-700` | Nút chính (`Button` primary), link, chữ nhấn, tab active, logo, hero trang chủ, nền màn Đăng nhập |
| Màu phụ — chữ | `#000000` | `slate-900` / `slate-800` | Tiêu đề, chữ thường (thang `slate` ánh xanh nhẹ, hợp navy) |

- 2 mốc `brand-50 = #F3F7FF` và `brand-700 = #21408F` là **cố định**; các sắc 100–600, 800–950 chỉ nội suy từ đó cho hover (`brand-800`), viền, focus ring (`brand-500`). Không đổi 2 mốc này.
- Tô nền đặc màu thương hiệu dùng `bg-brand-700` (không dùng `bg-brand-600`); hover → `brand-800`.
- Ngoài thang brand chỉ được dùng: `red-*` cho lỗi/xóa, `amber-*` cho cảnh báo/đang chờ/đang phát triển. Không thêm xanh lá, tím, cam... Ngoại lệ user chốt: **màu nhóm tài liệu** do admin chọn trong 10 màu, chỉ màu lạnh (`features/documents/groupColors.ts`, khóa khớp `GroupColor` ở backend); **kết quả thi** (màn kết quả, trang Kết quả đánh giá) dùng `emerald-*` cho Đạt, `red-*` cho Không đạt.
- Đổi `tailwind.config.js` xong phải `docker compose restart frontend` — Vite không tự nạp lại config Tailwind.
- Logo công ty: file gốc `apps/frontend/public/brand/logo-hkmedi.png` (chữ navy, nền trong suốt) — hiển thị qua component `BrandLogo` (Header, Đăng nhập), chỉ đặt trên nền sáng. Favicon/app icon (`public/brand/favicon-32.png`, `favicon.ico`, `apple-touch-icon.png`, `icon-512.png`) = phần chữ "HK" cắt từ logo, chữ trắng trên ô vuông bo góc nền `#21408F`. Đổi logo thì sinh lại các icon này từ file mới, không vẽ tay logo bằng SVG/Icon.
- Khi đổi model backend (`app/models/`), luôn sinh migration mới: `alembic revision --autogenerate -m "..."`, review file sinh ra trước khi commit. Không dùng `Base.metadata.create_all()`.

## Mẫu "Phân quyền xem theo phòng ban / chức danh / Zei Level / tài khoản" (dùng lại cho mọi chỗ cần giới hạn người xem)

User sẽ áp dụng kiểu phân quyền này ở nhiều chỗ khác. Khi được yêu cầu "phân quyền" cho 1 đối tượng mới (nhóm, thư mục, khóa đào tạo...), làm **đúng theo mẫu này**, không tự nghĩ cơ chế khác. Bản gốc: nhóm nghiệp vụ của Tài liệu văn bản ban hành.

**Quy tắc (giữ nguyên giữa các chỗ):**
- Mỗi đối tượng có 4 danh sách: **phòng ban được xem** (`Department`), **chức danh được xem** (`Position`, cả hai cấu hình ở Hồ sơ nhân sự › Phòng ban & chức danh), **Zei Level được xem** (`PositionLevel` của chức danh đang giữ, danh sách cố định nên lưu thẳng giá trị) và **tài khoản được xem** (`User`).
- **Mặc định của MỌI chỗ có nút Phân quyền = System Admin + chức danh CEO** (user chốt): seed ở `scripts/seed_access_defaults.py` (DB mới tự chạy qua `scripts/seed.py`), nút **Reset** đưa về đúng giá trị này - cả hai đọc `DEFAULT_POSITION_TITLES` (`app/common/access.py`). Thêm chỗ phân quyền mới thì thêm khóa vào bảng đó. Riêng từng tài liệu mặc định "theo nhóm". Danh sách trống (admin chủ động bỏ hết rồi lưu) = tất cả được xem. Đối tượng mới có mặc định khác trống thì thêm vào bảng đó + endpoint `.../default` + prop `loadDefault` của `AccessControlModal`.
- Có chọn ⇒ người dùng xem được khi **phòng ban HOẶC chức danh HOẶC Zei Level của hồ sơ nhân viên gắn với tài khoản** nằm trong danh sách tương ứng **HOẶC** tài khoản nằm trong danh sách tài khoản (OR, không phải AND).
- Phòng ban đang được dùng để phân quyền thì không xóa được (`department_access_usage`): xóa có thể làm danh sách thành trống = ai cũng xem được.
- **System Admin luôn xem được tất cả** và là vai trò duy nhất được cấu hình phân quyền (trừ khi user chỉ định thêm vai trò khác).
- Người không có quyền: đối tượng **biến mất khỏi danh sách** (không hiện mờ/khóa), truy cập trực tiếp trả **404** (không phải 403, để không lộ sự tồn tại), và mọi API con (danh sách tài liệu, tìm kiếm...) cũng phải lọc theo cùng quy tắc.

**Đang áp dụng ở:** (1) nhóm nghiệp vụ Tài liệu văn bản ban hành, (2) mọi chức năng chính ở trang chủ (`MODULE_KEYS`), **trừ Tài liệu văn bản ban hành** (`OPEN_MODULE_KEYS` / `openToAll`: ai cũng vào được, không có nút Phân quyền ngoài trang chủ vì từng nhóm bên trong đã phân quyền - user chốt), (3) hai quyền phụ của Tài liệu văn bản ban hành: xem Lưu trữ và upload tài liệu (`ADMIN_DEFAULT_KEYS`) — ngoại lệ về mặc định: không chọn ai = **chỉ System Admin** (`has_admin_default_access`, prop `adminOnlyByDefault`). Người xem được Lưu trữ không khôi phục/xóa được; người upload được vẫn phải có quyền xem nhóm đích. (3b) **Đào tạo nội bộ: phân quyền = quyền QUẢN LÝ** (user chốt), không phải quyền xem: người không được chọn vẫn thấy và vào được, chỉ thấy đề thi được giao cho mình (`MANAGED_MODULE_KEYS`; API quản lý dùng `require_module_manage("training")`, API của người thi không được trả câu hỏi kèm đáp án, trừ API xem lại bài đã nộp). Kèm quyền phụ `training-archive`: xem Lưu trữ đề thi. (4) Hồ sơ nhân sự: chức năng chính "personnel" mặc định **chỉ System Admin** (`ADMIN_DEFAULT_MODULE_KEYS`, `adminOnlyByDefault` trong `config/modules.ts`) + 3 quyền phụ `personnel-detail` / `personnel-files` / `personnel-export` (nút Phân quyền trên trang); ai cũng luôn xem được hồ sơ, file, ảnh của chính mình. (5) **Từng tài liệu** trong nhóm (`issued_document_positions` / `_users` / `_departments` / `_levels`): danh sách trống = theo nhóm, có chọn = phải xem được nhóm **VÀ** thuộc danh sách (chỉ thu hẹp, không mở ra ngoài nhóm); kèm **Khóa tạm thời** (vẫn hiện tên, không xem trước/tải/chia sẻ được, trả 423). Người được đổi phân quyền/khóa tài liệu = System Admin + người upload tài liệu đó (`uploaded_by_id`). Quy tắc ở `can_view_document_rule` + bản SQL `document_visible_clause` trong `documents/router.py` — sửa thì sửa cả 2.

**Trang Quản lý phân quyền (`/admin/access`, chỉ System Admin, thẻ "Quản trị" ở trang chủ):** tổng hợp hiện trạng MỌI chỗ có nút Phân quyền và sửa ngay tại đó. Không có dữ liệu riêng: đọc `GET /access/overview` (thẳng DB) và sửa bằng **đúng popup + API của trang lẻ** → 2 nơi không thể lệch. Không cache: `AccessControlModal` luôn làm mới `ACCESS_OVERVIEW_KEY` sau khi lưu; trang tổng hợp `staleTime: 0`, tải lại khi mở/quay lại tab.
- **Thêm nút Phân quyền ở chỗ mới thì BẮT BUỘC đưa vào trang này:** quyền theo mã (module_access_*) → thêm 1 mục vào `src/config/accessRegistry.ts` (tên, mô tả, mặc định, `invalidateKeys` của trang hiển thị nó) và mở bằng `KeyAccessModal` ở cả 2 nơi; đối tượng có bảng riêng (như nhóm/tài liệu) → thêm vào `get_access_overview` (`app/modules/access/router.py`) + 1 mục trên `AccessOverviewPage`, mở bằng cùng popup với trang lẻ.
- Chức năng không có nút Phân quyền = công khai theo thiết kế, không liệt kê.

**Backend — phần dùng chung, KHÔNG viết lại:**
- `app/common/access.py`: `user_can_view(user, AccessLists, is_blocked)` là nơi DUY NHẤT chứa quy tắc; `ACCESS_ADMIN_ROLES`; `MODULE_KEYS` (phải khớp `key` trong `apps/frontend/src/config/modules.ts`); dependency `require_module_access("<key>")` gắn ở cấp router của phân hệ (đã gắn: documents, benefits, attendance, dev-requests; `/personnel` dùng `personnel_router_guard`: chặn `/employees*` theo "personnel", GET phòng ban/chức danh để mở cho dropdown, ghi phòng ban/chức danh chỉ admin).
- `app/modules/access/`: `GET /access/options` (phòng ban + chức danh + tài khoản active cho popup), `GET /access/modules` (chức năng chính user được xem + cờ `is_restricted`), `GET|PUT /access/modules/{key}`; `validate_access_rule().assign_to(obj)`, `rule_out(AccessLists.of(obj))` và schema `AccessRule {position_ids, user_ids, department_ids, levels}` dùng lại cho đối tượng khác.
- Đối tượng có bảng riêng (vd `DocumentGroup`): 4 bảng nối `<object>_positions` / `_users` / `_departments` / `_levels` (PK kép, FK `ondelete="CASCADE"`), relationship `allowed_positions` / `allowed_users` / `allowed_departments` (`lazy="selectin"`), `allowed_levels` (association proxy, mẫu `DocumentGroupLevel`) + property `is_restricted`; `GET|PUT .../{id}/access` dùng `AccessRule` + `validate_access_rule`. Đối tượng tĩnh (chức năng chính) thì 4 bảng nối theo mã (`module_access_*`).
- Thêm chức năng chính mới: thêm key vào `MODULE_KEYS` + `config/modules.ts`, bọc route bằng `guarded("<key>", ...)` trong `App.tsx`, và gắn `require_module_access("<key>")` vào router backend của nó.

**Frontend — phần dùng chung trong `src/components/ui/`:**
- `AccessButton` (nút "Phân quyền", tô nền + chấm khi đang giới hạn) — chỉ render khi `ACCESS_ADMIN_ROLES` (`src/api/access.ts`) chứa role user.
- `AccessControlModal` (nhận `subjectName`, `loadAccess`, `saveAccess`, `accessQueryKey`, `invalidateKeys`, `loadDefault` = giá trị Reset) — đã gồm `AccessPickers` (3 cột phòng ban / chức danh / tài khoản, cột giữa có 2 tab Chức danh - Zei Level, chọn Zei Level thì chức danh thuộc level đó tick sẵn, chỉ hiển thị, không có chiều ngược lại (user chốt; mục đang tick luôn nằm trên cùng danh sách), điện thoại là 3 tab; người được quyền nhờ phòng ban / chức danh hiện tick sẵn ở cột tài khoản, **chỉ hiển thị, không lưu** vào `user_ids`); tài khoản admin không hiện trong cột này vì luôn có mọi quyền, dòng trạng thái, Reset/Hủy/Lưu.
- `ConfirmDialog` — hộp xác nhận chuẩn của app; **không dùng `window.confirm()`** ở bất kỳ đâu (tone `brand` | `danger`; thao tác mất dữ liệu vĩnh viễn phải thêm `confirmPhrase` để bắt gõ chữ xác nhận; ngoại lệ user chốt: chuyển đề xuất phát triển sang "Đã xử lý" chỉ cần bấm xác nhận).
- `BlockingLoader` — lớp phủ "đang gửi / đang tải lên" chặn thao tác và hỏi lại khi thoát trang; dùng cho mọi thao tác phải chờ, nhất là có tải file (mẫu: upload tài liệu, gửi đề xuất phát triển).
- `ModuleGuard` (`components/layout/`) + hook `useVisibleModules` — ẩn/chặn chức năng chính theo quyền.

**File đính kèm của đối tượng được phân quyền:** tải qua endpoint có kiểm tra `can_view_...` (không có link file công khai) — mẫu: Tài liệu văn bản ban hành lưu file riêng tư trên Google Drive (`app/common/google_drive.py`, `app/modules/documents/files.py`), tải qua `GET /documents/{id}/download`. Không trả `file_url` ra API.

## Khi cần chi tiết hơn

- [README.md](README.md) — chạy dự án, kiến trúc backend/frontend tóm tắt.
- [DEPLOYMENT.md](DEPLOYMENT.md) — deploy lên hosting thật (biến môi trường production, lưu file trên Google Drive, volume cho ảnh đại diện, tách release/start command). **Mục 9 = bảng mọi cấu hình phân quyền mặc định** và chỗ seed của từng cái: đổi/thêm mặc định nào thì cập nhật bảng đó.
- [srs_quan_ly_nhan_su.md](srs_quan_ly_nhan_su.md) mục 6 — snapshot chi tiết nhất về hiện trạng code, cập nhật mỗi khi có thay đổi lớn.
