# HKMedi One v1.0 — Đặc tả Yêu cầu Phần mềm (SRS)

> **Phiên bản tài liệu:** 2026-10-27
>
> **Cấu trúc tài liệu:**
> - **Mục 1–5:** *yêu cầu* của hệ thống (cái hệ thống phải làm).
> - **Mục 6:** *hiện trạng code*, tức những gì đã thực sự được xây dựng. Luôn đọc mục 6 trước khi bắt đầu làm việc với repo.
>
> **Quy ước giữ số mục:** số mục 3.1.2.A–D, 3.4.1, 3.4.2 được tham chiếu trong code và README, nên khi chỉnh sửa tài liệu **không đánh số lại** các mục này.

---

# 1. Giới thiệu chung

## 1.1. Mục đích
Tài liệu này mô tả yêu cầu chức năng và phi chức năng cho **HKMedi One v1.0**, nền tảng web vận hành doanh nghiệp nội bộ của Zei Group. Tài liệu dùng cho hai mục đích:
- Làm cơ sở để đội phát triển xây dựng từng phân hệ.
- Làm tài liệu tham chiếu chung cho các bên liên quan trong suốt vòng đời dự án.

## 1.2. Phạm vi sản phẩm
HKMedi One số hóa các nghiệp vụ vận hành nội bộ trên cùng một nền tảng:
- **Nhân sự:** hồ sơ nhân viên, tài liệu đính kèm, dữ liệu nền (phòng ban, chức danh).
- **Hợp đồng lao động** và **phúc lợi**.
- **Chấm công & nghỉ phép:** ticket nghỉ duyệt nhiều cấp, quỹ ngày nghỉ theo loại.
- **Quản lý tài sản** cấp phát cho nhân viên (dự kiến).
- **Quản trị hệ thống:** tài khoản, phân quyền.

## 1.3. Công nghệ
| Lớp | Công nghệ |
|---|---|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS + React Router + TanStack Query + Zustand (SPA) |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic (RESTful API, JWT) |
| Database | MySQL 8 |
| Hạ tầng dev | Docker Compose (`db`, `adminer`, `backend`, `frontend`) |

Giao diện responsive cho Desktop, Tablet và Mobile Web; dùng qua trình duyệt, không cần cài ứng dụng native.

# 2. Mô tả tổng quan hệ thống

## 2.1. Phân quyền người dùng (RBAC Roles)
Mỗi tài khoản có **đúng 1 vai trò**. Vai trò quyết định *được truy cập chức năng nào*.

| Vai trò | Mã | Phạm vi quyền hạn |
| :--- | :--- | :--- |
| **Nhân viên** | `employee` | Xem hồ sơ; gửi ticket nghỉ phép và theo dõi trạng thái; xem quỹ ngày nghỉ và chấm công của mình. |
| **Quản lý trực tiếp** | `line_manager` | Như Nhân viên, cộng thêm xử lý ticket của cấp dưới khi được chọn làm người duyệt (xem mục 2.2 và 3.4.1). |
| **Quản trị nhân sự** | `hr_admin` | Quản lý toàn bộ hồ sơ nhân sự, tài liệu, hợp đồng, phúc lợi; xem mọi ticket và chấm công toàn công ty; cấu hình quỹ ngày nghỉ. |
| **Quản trị hệ thống** | `system_admin` | Toàn bộ quyền của HR, cộng thêm quản lý tài khoản, phân quyền và mọi cấu hình (phòng ban, chức danh, danh mục...) — thực hiện ngay trong màn của từng chức năng. |

## 2.2. Cấp duyệt tổ chức (Approval Level)
**Quyền duyệt ticket nghỉ** được xác định bởi **cấp duyệt** của người đó trong tổ chức, *không* phụ thuộc vai trò RBAC. Hai yếu tố tạo nên cấp duyệt:

- **Cấp duyệt gắn theo Chức danh** (cấu hình ở Hồ sơ nhân sự › Phòng ban & chức danh, mục 3.5). Có 4 cấp: `Nhân viên` < `Trưởng phòng` < `Giám đốc` < `CEO`.
- **Khác với Zei Level:** Zei Level (mục 3.5) chỉ để hiển thị, lọc, thống kê; không ảnh hưởng luồng duyệt.
- **Chuỗi quản lý trực tiếp:** mỗi hồ sơ nhân viên có dữ liệu *Quản lý trực tiếp* (cột `manager_id`; đã bỏ khỏi form vì không có trong file nhân sự, giá trị cũ vẫn được dùng), tạo thành chuỗi nhân viên → trưởng phòng → giám đốc → CEO. Hệ thống dùng chuỗi này để điền sẵn người duyệt mặc định.

**Ví dụ:** một kế toán viên có vai trò `employee` và cấp duyệt `Nhân viên`. Trưởng phòng Kế toán có vai trò `line_manager` và cấp duyệt `Trưởng phòng`, vì chức danh của họ là "Trưởng phòng".

## 2.3. Danh sách phân hệ
| Mục | Phân hệ | Route frontend | Trạng thái (chi tiết ở mục 6.3) |
|---|---|---|---|
| 3.1 | Hồ sơ nhân sự | `/personnel`, `/personnel/:id` | Đã triển khai |
| 3.2 | Hợp đồng | `/contracts` | Có API cơ bản, UI là trang chờ |
| 3.3 | Phúc lợi | `/benefits` | Có API cơ bản, UI là trang chờ |
| 3.4 | Chấm công & Nghỉ phép | `/attendance` | Ticket nghỉ + workflow + quỹ ngày nghỉ đã triển khai |
| 3.5 | Phòng ban & chức danh (trước là Master Data) | nút trong `/personnel`, chỉ System Admin | Đã triển khai |
| 3.6 | Quản lý tài sản | `/assets` | Trang chờ, phát triển sau |
| 3.7 | Quản trị hệ thống | (không có màn riêng) | User chốt bỏ thẻ ở trang chủ (2026-12-27); quản lý các admin khác nằm ở Trang cá nhân của admin chính (API `/users/admins`), link cũ `/admin/users` về trang chủ |
| 3.8 | Đào tạo nội bộ | `/training` | Ngân hàng câu hỏi, kỳ khảo sát + đề thi, làm bài, kết quả đánh giá đã có; gồm câu tự luận chấm tay, đánh giá thực hành |

**Trang chủ (`/`)** hiển thị mỗi phân hệ thành một thẻ (box) truy cập nhanh.

---

# 3. Yêu cầu chức năng chi tiết

## 3.1. Hồ sơ nhân sự (Personnel Profile Management)

### 3.1.1. Mục tiêu
HR có thể thêm mới, tra cứu nhanh và quản lý hồ sơ nhân viên, kèm theo các tài liệu pháp lý dạng PDF.

### 3.1.2. Yêu cầu chức năng

#### A. Thêm mới hồ sơ nhân sự
- **Quyền:** chỉ HR Admin / System Admin.
- **Các nhóm trường trên form** (tên trường theo đúng dòng tiêu đề file danh sách nhân sự của công ty; form tạo mới, popup sửa và trang chi tiết dùng chung một bộ trường)
  - *Thông tin nhân sự:* Phòng ban / Team, Họ và tên, Giới tính, Chức danh, Ngày sinh, Số điện thoại, Chuyên môn nghiệp vụ, CCCD, Ngày cấp CCCD, Nơi cấp CCCD, Quê quán/Địa chỉ.
  - *Nhận việc, thử việc:* Ngày nhận việc, Số ngày thử việc, Ngày hết thử việc, Trạng thái thử việc, Đã ký HĐ thử việc?
  - *HĐLĐ, lương, BHXH:* Ngày ký HĐLĐ, Số HĐLĐ, Ngày tái ký HĐLĐ, Ngày được tăng lương gần nhất, Mức lương hiện tại, Trạng thái BHXH, Ngày bắt đầu đóng BHXH.
  - *Trạng thái nhân sự:* Trạng thái NS, Ngày nghỉ việc, Lý do nghỉ việc, Ghi chú.
  - **Đang thử việc (tự tính, không chọn tay):** chưa nghỉ việc và (Trạng thái thử việc = "Đang thử việc", hoặc chưa có kết quả + chưa có Ngày ký HĐLĐ + có thông tin thử việc). Quá ngày hết thử việc mà chưa có kết quả vẫn tính, kèm cảnh báo "quá hạn". Ngày hết thử việc = Ngày nhận việc + Số ngày thử việc. Quy tắc nằm ở `Employee.on_probation` + `on_probation_clause()` (backend) và `isOnProbation` (frontend) - sửa thì sửa cả 3.
  - **Thẻ thống kê:** Tổng nhân sự = đang làm việc + đang thử việc (không gồm đã nghỉ việc); "tháng này" theo giờ Việt Nam (`app/common/dates.py`).
  - *Ngân hàng, Facebook:* Số tài khoản ngân hàng, Ngân hàng, Link Facebook.
  - *Hồ sơ giấy tờ:* bảng chọn Đủ / Thiếu cho 7 loại (CCCD, Sơ yếu lý lịch, Giấy khám sức khỏe, Bằng cấp/chứng chỉ, Giấy khai sinh, Xác nhận cư trú, Đơn xin việc) và Note. Nút **Thêm giấy tờ** thêm dòng ngoài 7 loại, riêng từng nhân viên (đổi tên, xóa được, tối đa 30, không trùng tên; cột `employees.hs_extra`); Excel xuất gộp vào cột "HS - Giấy tờ khác", nhập từ Excel chưa đọc cột này.
  - *File (Google Drive):* HĐ thử việc, HĐLĐ, Cam kết/bảo mật, Link hồ sơ; mỗi loại nhiều file.
- **Tài khoản đăng nhập** = mã nhân viên tự sinh (vd `tambt`, cột `users.username`), tạo cùng hồ sơ với mật khẩu mặc định. Tài khoản hệ thống (`admin`) đặt tay.
- **Email** là email liên hệ (gmail...), không bắt buộc, không dùng để đăng nhập (không có trong file gốc, user yêu cầu giữ).
- **Ghi chú** và **Note** là ghi chú nội bộ: chỉ người có quyền xem chi tiết hồ sơ thấy, chính nhân viên không thấy.
- **Mã nhân viên (`employee_code`) được hệ thống tự sinh, không cho nhập tay:**
  - **Công thức:** *tên* + *chữ cái đầu của họ và tên đệm*, bỏ dấu, viết thường. Ví dụ: Đặng Văn Long → `longdv`.
  - **Trùng mã:** nếu mã đã **từng được cấp** cho bất kỳ ai, kể cả nhân viên đã nghỉ hoặc đã bị xóa, thì thêm số tăng dần phía sau: `longdv1`, `longdv2`… Mọi mã đã cấp được lưu vĩnh viễn trong sổ đăng ký mã nên không bao giờ bị cấp lại.
  - **Xem trước:** form hiển thị rõ mã dự kiến, cập nhật ngay khi gõ họ tên.
  - **Chốt mã:** mã thật được chốt lúc bấm *Lưu*. Nếu có người khác vừa tạo trùng mã thì số đuôi tự tăng, không báo lỗi.
- **Kiểm tra hợp lệ:**
  - **Bắt buộc (form thêm, form sửa, nhập từ file):** Phòng ban / Team, Họ và tên, Chức danh, Zei Level (tự lấy theo chức danh, bắt buộc chọn khi tạo chức danh), Giới tính, Ngày sinh, Số điện thoại, CCCD, Quê quán/Địa chỉ. Quy tắc: họ tên không chứa số; ngày sinh từ 1930 và đủ 15 tuổi; SĐT 10 số bắt đầu bằng 0 (nhận +84, tự bỏ khoảng trắng / dấu chấm); CCCD 12 số hoặc CMND 9 số. Lỗi hiện ngay dưới từng ô, bấm Lưu thì đưa tới ô sai đầu tiên. Quy tắc nằm ở `check_required_field` (`personnel/schemas.py`) và `employeeValidation.ts`, sửa thì sửa cả 2. Hồ sơ cũ còn thiếu vẫn xem được, khi sửa phải bổ sung đủ mới lưu được.
  - Kiểm tra trùng *CCCD*.

#### B. Danh sách nhân sự
- **Desktop:** dạng bảng gồm các cột Ảnh đại diện (chữ viết tắt), Họ và tên, Mã NV, Số điện thoại, Phòng ban / Team, Trạng thái NS.
- **Mobile:** dạng thẻ rút gọn.
- **Phân trang:** chọn 10 / 20 / 50 bản ghi mỗi trang.
- **Sắp xếp:** theo họ tên hoặc ngày vào làm.
- **Giữ trạng thái khi quay lại:** từ khóa tìm kiếm, trang và cách sắp xếp được lưu trên URL, nên bấm *Back* vẫn giữ nguyên.
- **Trang chi tiết:** bấm tên nhân viên để mở trang `/personnel/:id`, xem và sửa đầy đủ thông tin. Chỉ HR/Admin được sửa; vai trò khác chỉ xem.

#### C. Tìm kiếm real-time đa trường
- **Cách lọc:** một ô tìm kiếm chung, tự lọc khi gõ (có debounce 300ms), không cần bấm nút.
- **Cách khớp:** không phân biệt hoa/thường, khớp một phần chuỗi.
- **Các trường được tìm:** Mã nhân viên, Họ và tên, Email, Số CCCD.

#### D. Tài liệu đính kèm & Trình xem PDF
- **Nhiều tài liệu cho một nhân viên:** mỗi nhân viên có **nhiều tài liệu**, mỗi tài liệu thuộc một loại: *HĐ thử việc*, *HĐLĐ*, *Cam kết/bảo mật*, *Link hồ sơ*. File thuộc 2 loại cũ (*Phụ lục hợp đồng*, *Tài liệu khác*) vẫn hiện nếu còn, không tải lên mới.
- **Tải lên:** nhận PDF, Word, Excel, PowerPoint, ảnh, tối đa 25MB mỗi file. Mỗi lần tải lên là **thêm mới**, giữ nguyên tài liệu cũ, kể cả khi nhân viên đã có hợp đồng.
- **Xóa:** HR xóa từng tài liệu, có bước xác nhận ngay trên dòng. Xóa là xóa hẳn cả bản ghi lẫn file.
- **Trang chi tiết nhân viên:** phần "Hợp đồng & tài liệu (n)" liệt kê mọi tài liệu (mới nhất lên đầu) với tên file, loại và ngày tải lên. Bấm một tài liệu để mở popup xem PDF.
- **Danh sách nhân viên:** cột *Tài liệu* hiển thị "Xem tài liệu (n)".
  - Bấm vào mở popup **danh sách tài liệu**.
  - Bấm một tài liệu để xem PDF chi tiết.
  - **Đóng phần xem chi tiết sẽ quay lại danh sách tài liệu**, không đóng hẳn popup.
- **Popup xem PDF:** trình đọc PDF nhúng, có nút đóng (X, Esc, hoặc bấm ra ngoài) và nút *Tải xuống*.

### 3.1.3. Yêu cầu kỹ thuật giao diện
- Ô tìm kiếm dùng debounce để không giật lag khi danh sách lớn.
- Dùng lại các component chung (`Button`, `Modal`, `Pagination`, `Icon`) và thang màu `brand-*`.

## 3.2. Hợp đồng (Contract Management)
- **Loại hợp đồng:** thử việc, xác định thời hạn, không xác định thời hạn, thời vụ.
- **Thông tin lưu trữ:** số hợp đồng, ngày ký, ngày hiệu lực, ngày hết hạn, lương thỏa thuận, phụ lục.
- **Cảnh báo hết hạn:** thông báo HR trước khi hợp đồng hết hạn (ví dụ 30 / 60 ngày).

## 3.3. Phúc lợi (Benefits Management)
- **Danh mục gói phúc lợi:** BHYT, BHXH, bảo hiểm sức khỏe cao cấp, phụ cấp ăn trưa / gửi xe / điện thoại, khám sức khỏe định kỳ.
- **Phân bổ:** gán gói cho từng nhân viên hoặc nhóm nhân viên.
- **Lịch sử:** nhân viên tra cứu phúc lợi được hưởng và lịch sử sử dụng/thanh toán.

## 3.4. Chấm công & Nghỉ phép (Attendance & Leave Management)

### Tổng quan trang `/attendance`
- **Đầu trang:**
  - Nút chính **"Tạo ticket của bạn"**.
  - Link **"Xem quỹ ngày nghỉ của tôi"**, xem mục 3.4.2.
- **Các tab** (tab đang chọn được lưu trên URL):

| Tab | Ai thấy | Nội dung |
|---|---|---|
| Ticket của tôi | Mọi tài khoản có hồ sơ nhân viên | Chỉ các ticket do mình tạo |
| Chờ tôi xử lý | Cấp duyệt Trưởng phòng trở lên | Các ticket mà bước hiện tại đang chờ chính mình; số lượng hiển thị trên tab |
| Tất cả đơn | HR Admin / System Admin | Mọi ticket toàn công ty |
| Chấm công | Tất cả | Bản ghi giờ vào/ra; nhân viên chỉ thấy của mình, HR/Admin thấy toàn công ty |
| Quỹ ngày nghỉ | HR Admin / System Admin | Xem và cấu hình quỹ của từng nhân viên (mục 3.4.2) |

- **Ticket:** bấm một ticket để mở popup chi tiết, gồm thông tin đơn, **dòng thời gian các bước duyệt** (ai xử lý, lúc nào, ghi chú) và các nút thao tác theo quyền.

### Loại nghỉ
Nghỉ phép năm · Nghỉ ốm · Nghỉ bù · Thai sản · Nghỉ không lương · Khác (việc riêng). Có thể đăng ký theo ngày hoặc nửa ngày.

### Các yêu cầu khác của phân hệ (chưa triển khai)
- **Chấm công trực tuyến:** check-in/check-out trên web, có thể kiểm tra IP/GPS.
- **Ticket "Giải trình chấm công"** (quên check-in/out, đi muộn, về sớm, công tác).
- **Bảng tổng hợp công tháng:** ngày công thực tế, đi muộn, về sớm, OT, ngày nghỉ theo loại, làm căn cứ tính lương.

### 3.4.1. Workflow duyệt ticket nghỉ (Leave Approval Workflow)

**Luồng duyệt theo cấp duyệt của người tạo ticket:**

| Người tạo | Bước 1 | Bước 2 | Bước 3 |
|---|---|---|---|
| Nhân viên | Tạo ticket | Trưởng phòng **xác nhận** | Giám đốc **duyệt** |
| Trưởng phòng | Tạo ticket | Giám đốc **duyệt** | — |
| Giám đốc | Tạo ticket | CEO **duyệt** | — |
| CEO | Tạo ticket → **tự động duyệt** (không có cấp trên) | — | — |

```
Nhân viên tạo ticket ──► Trưởng phòng xác nhận ──► Giám đốc duyệt ──► ĐÃ DUYỆT
                              │ từ chối                 │ từ chối
                              ▼                         ▼
                           TỪ CHỐI                   TỪ CHỐI
```

**Chọn người duyệt khi tạo ticket:**
- **Bắt buộc chọn đủ:** form liệt kê các bước theo bảng trên. Người tạo **bắt buộc chọn người duyệt cho mọi bước**; nhân viên không được tự bỏ qua bước Trưởng phòng.
- **Ô tìm kiếm của mỗi bước chỉ trả về người giữ đúng cấp của bước đó.** Ví dụ với nhân viên, bước 2 chỉ ra các Trưởng phòng và bước 3 chỉ ra các Giám đốc. Tương tự cho Trưởng phòng và Giám đốc.
- **Tìm theo** họ tên hoặc tài khoản (mã NV). Kết quả không gồm nhân viên đã nghỉ việc và không gồm chính người tạo.
- **Người duyệt mặc định:** mỗi bước được điền sẵn người đầu tiên giữ đúng cấp khi đi ngược chuỗi quản lý trực tiếp của người tạo. Người tạo có thể đổi sang người khác cùng cấp.
- **Kiểm tra phía backend:** backend kiểm tra lại cấp duyệt, số bước và trạng thái làm việc của từng người được chọn.

**Xử lý ticket:**
- **Thứ tự bước:** các bước được sinh sẵn lúc tạo ticket và xử lý **lần lượt**. Chỉ người duyệt của **bước hiện tại** mới thao tác được; không duyệt vượt bước.
- **Từ chối** ở bất kỳ bước nào → ticket chuyển *Từ chối*, các bước sau chuyển *Bỏ qua*.
- **Đồng ý ở bước cuối** → ticket chuyển *Đã duyệt*. Người duyệt có thể kèm ghi chú.
- **Hủy:** người tạo được hủy ticket khi ticket còn *Chờ duyệt*.

**Trạng thái ticket:** `Chờ duyệt` → `Đã duyệt` / `Từ chối` / `Đã hủy`.
**Trạng thái từng bước:** `Đang chờ` / `Đồng ý` / `Từ chối` / `Bỏ qua`.

### 3.4.2. Quỹ ngày nghỉ (Leave Balance)

Mỗi nhân viên có **quỹ ngày nghỉ riêng cho từng loại nghỉ, theo từng năm**. HR cấu hình quỹ cho từng nhân viên; nhân viên chưa được cấu hình thì dùng **quỹ mặc định** (tạm thời giống nhau cho mọi nhân viên):

| Loại nghỉ | Số ngày / năm |
|---|---|
| Nghỉ phép năm | 12 |
| Nghỉ ốm | 30 |
| Nghỉ bù | 5 |
| Thai sản | 130 (ngày làm việc, khoảng 6 tháng) |
| Nghỉ không lương | 30 |
| Khác (việc riêng) | 3 |

**Cách tính:**
- **Đếm ngày:** chỉ tính **ngày làm việc thứ 2 – thứ 6** (chưa trừ ngày lễ); nghỉ nửa ngày = 0,5. Ticket chỉ gồm thứ 7 / chủ nhật thì không hợp lệ. Ticket được tính vào năm của *ngày bắt đầu*.
- **Quỹ chỉ thực sự bị trừ khi ticket được duyệt xong mọi bước:**
  - **Đã dùng** = tổng ngày của các ticket *đã duyệt xong*.
  - **Còn lại trong quỹ** = Được cấp − Đã dùng.
- **Đang chờ duyệt** = tổng ngày của các ticket đang trong quá trình duyệt, kể cả khi trưởng phòng đã xác nhận nhưng giám đốc chưa duyệt. Phần này *chưa trừ* vào quỹ. Ticket bị từ chối hoặc đã hủy thì không còn được tính.
- **Có thể đăng ký thêm** = Còn lại trong quỹ − Đang chờ duyệt.
- **Không lưu số đã dùng:** hệ thống chỉ lưu số ngày *được cấp*; số đã dùng và đang chờ duyệt luôn được tính trực tiếp từ các ticket nên không bị lệch.

**Kiểm tra khi tạo ticket** (tính cả quỹ hiện có lẫn các ticket đang được xử lý):
- **Chỉ cho gửi** khi ticket có ít nhất 1 ngày làm việc và **số ngày ≤ "Có thể đăng ký thêm"** của loại nghỉ tương ứng. Backend kiểm tra lại khi nhận ticket.
- **Ví dụ:** quỹ "Khác" có 3 ngày và đang có 1 ticket 2 ngày chờ duyệt. Quỹ vẫn còn 3 ngày, nhưng chỉ đăng ký thêm được 1 ngày.
- **Form hiển thị:** còn lại / được cấp, số ngày đang chờ duyệt ở ticket khác, số có thể đăng ký thêm, và số ngày làm việc của ticket đang tạo. Khi vượt quỹ, dòng này chuyển đỏ và nút *Gửi* bị khóa.

**Giao diện:**
- **Mọi nhân viên:** popup *"Quỹ ngày nghỉ của tôi"* (chọn được năm) hiển thị từng loại nghỉ, gồm số còn lại / được cấp và thanh tiến độ (đã dùng; đang chờ duyệt).
- **HR / Admin:** tab *"Quỹ ngày nghỉ"* là bảng mọi nhân viên × loại nghỉ (còn lại / được cấp, kèm số chờ duyệt). Có tìm theo tên/mã và chọn năm. Bấm *Sửa* để cấu hình số ngày được cấp từng loại.

## 3.5. Phòng ban & chức danh (Dữ liệu nền, trước là Master Data)
- **Vị trí & quyền:** nút **Phòng ban & chức danh** trong màn Hồ sơ nhân sự, chỉ System Admin thấy và thao tác. Người khác vẫn đọc được danh sách (dropdown trong form).
- **Phòng ban:** tên, mã (duy nhất). Không cho xóa khi còn nhân viên thuộc phòng ban đó.
- **Zei Level:** mỗi chức danh có 1 level `Nhân viên` < `Trưởng nhóm` < `Trưởng phòng` < `Giám đốc` < `CEO`. Nhân viên tự có level theo chức danh đang giữ, không nhập riêng từng người; đổi level của chức danh là áp dụng ngay cho mọi người giữ chức danh đó. Hiện cạnh chức danh ở danh sách, hồ sơ, trang cá nhân, file Excel; danh sách lọc và sắp xếp được theo level.
- **Chức danh:** tên chức danh, **Zei Level** (đổi được ngay trên bảng) và **Quản lý trực tiếp** (tên hiển thị của *cấp duyệt* `approval_level`; Nhân viên / Trưởng phòng / Giám đốc / CEO), dùng cho workflow ở mục 3.4.1. Không cho xóa khi còn nhân viên giữ chức danh đó.

## 3.6. Quản lý tài sản (Asset Management) — *dự kiến*
- Theo dõi danh mục tài sản và thiết bị cấp phát cho từng nhân viên.
- Quản lý lịch sử bàn giao và thu hồi.
- Hiện đã có box ở trang chủ và trang chờ `/assets`, chưa đặc tả chi tiết.

## 3.7. Quản trị hệ thống (System Administration)
- Quản lý tài khoản đăng nhập: tạo, khóa, gán vai trò.
- Cấu hình chung và bảo mật truy cập.
- Mỗi tài khoản có thể liên kết với **một** hồ sơ nhân viên. Tài khoản hệ thống không liên kết (ví dụ `admin`) **không tạo được ticket nghỉ**.

---

# 4. Yêu cầu phi chức năng

## 4.1. Giao diện và khả năng đáp ứng
- **Thiết kế:** hiện đại, trực quan, dùng **thang màu thương hiệu `brand-*`** (bộ nhận diện HKMedi: nền `#F3F7FF`/`#FFFFFF`, chữ/nhấn `#21408F`/`#000000`) xuyên suốt; phân hệ mới không tự thêm màu khác.
- **Trình duyệt hỗ trợ:** Chrome, Safari, Firefox, Edge.
- **Responsive:** bảng trên desktop chuyển sang dạng thẻ trên mobile.

## 4.2. Hiệu năng và bảo mật
- **Hiệu năng:** SPA tải nhanh; API phản hồi dưới 2 giây cho thao tác thông thường.
- **Bảo mật:**
  - HTTPS khi triển khai thật.
  - Đăng nhập bằng JWT.
  - Phân quyền RBAC kiểm tra ở **từng endpoint** backend.
  - Mọi quy tắc nghiệp vụ (cấp duyệt, quỹ ngày nghỉ, quyền xem) đều được **backend kiểm tra lại**, không chỉ dựa vào giao diện.
- **Dữ liệu:**
  - Schema quản lý bằng migration (Alembic).
  - Cần cơ chế backup định kỳ.

---

# 5. Kế hoạch phát triển tiếp theo (Backlog)

| Phân hệ | Việc cần làm |
|---|---|
| 3.4 Chấm công | Check-in/out trên web; ticket "Giải trình chấm công" (hiện mới có UI); bảng tổng hợp công tháng; tính ngày lễ khi đếm ngày nghỉ; API check-in/out cần ràng buộc theo người đăng nhập (hiện nhận `employee_id` từ URL). |
| 3.4 Nghỉ phép | Đính kèm giấy tờ (giấy khám bệnh...); thông báo cho người duyệt; tách ticket bắc cầu qua 2 năm. |
| 3.2 Hợp đồng | UI quản lý hợp đồng, cảnh báo hết hạn. |
| 3.3 Phúc lợi | UI danh mục, gán gói, lịch sử sử dụng. |
| 3.6 Tài sản | Đặc tả và xây dựng phân hệ. |
| 3.7 Quản trị | Đã bỏ màn riêng theo yêu cầu; nếu cần quản lý tài khoản thì đặt trong Hồ sơ nhân sự. |
| Triển khai | Xem mục 6.7. |

---

# 6. Phụ lục: Trạng thái triển khai hiện tại (Implementation Snapshot)

> Mục này mô tả **những gì đã thực sự được xây dựng** trong code, để khi đổi máy hoặc `git pull` về máy mới có thể dựng lại môi trường và biết chính xác dự án đang ở đâu. **Cập nhật lần cuối: 2026-10-27.** Nếu mục này lệch với code thực tế thì code là nguồn đúng; hãy sửa lại mục này cho khớp.

## 6.1. Tên sản phẩm & bộ nhận diện
- **Tên hiển thị:** **HKMedi One v1.0** (lịch sử đổi tên: "HRM Web App" → "Zei Group HR" → "Zei OXA v1.0" → "Zei One v1.0" → "HKMedi One v1.0").
- **Khẩu hiệu trang chủ:** "Vận hành doanh nghiệp tập trung, gọn nhẹ và trực quan".
- **Logo/favicon:** mark chữ "Z" trên nền brand — `apps/frontend/public/favicon.svg` và icon `logo` trong `src/components/ui/Icon.tsx`.
- **Màu chủ đạo:** `apps/frontend/tailwind.config.js` (`brand-50` → `brand-950`).

## 6.2. Cấu trúc code
- **Backend:** `apps/backend/app/modules/<domain>/` gồm `router.py` + `schemas.py` (+ `service.py`). Mẫu đầy đủ nhất: `personnel/`, `attendance/`.
- **Frontend:** `apps/frontend/src/features/<domain>/`, component chung ở `src/components/ui/`, gọi API ở `src/api/`, kiểu dữ liệu ở `src/types/`.
- **RBAC:**
  - `require_roles(...)` trong `app/common/deps.py`.
  - `get_current_employee` (cùng file) lấy hồ sơ nhân viên của tài khoản đăng nhập.
  - `/auth/me` trả kèm `employee` (`id`, `employee_code`, `full_name`, `approval_level`); frontend lấy qua hook `useMe()`.

**Giao diện điện thoại (< 640px):** thiết kế riêng, không chỉ xếp chồng: trang chủ và nhóm tài liệu là lưới icon 4 cột (chức năng ghim lên đầu), thao tác phụ gom vào nút "⋯", bộ lọc thu gọn, popup trượt từ dưới lên, xem nhanh tài liệu toàn màn hình. Component dùng chung: `AppTile`, `ActionMenu`, `ManageSheet`, `FilterButton`. Quy tắc cho màn mới: CLAUDE.md, mục "Điện thoại là ca dùng chính".

## 6.3. Mức độ hoàn thiện từng phân hệ

### 3.1 Hồ sơ nhân sự — ĐÃ TRIỂN KHAI theo mục 3.1
- **Sinh mã nhân viên:** `employee_code_base()` và `generate_employee_code()` trong `app/modules/personnel/service.py`. Bảng `employee_code_registry` lưu mọi mã đã cấp (chỉ ghi thêm, không xóa).
- **Tài liệu:** bảng `employee_documents`.
  - Loại tài liệu: `probation_contract` / `employment_contract` / `confidentiality` / `profile` (2 loại cũ: `contract_appendix`, `other`).
  - File lưu riêng tư trên Google Drive, tải/xem qua API có kiểm tra quyền. Bản ghi cũ từng lưu trên đĩa (`uploads/`) không còn mở được, cần upload lại.
  - Form upload tự điền Tiêu đề và Mô tả bằng tên file (bỏ đuôi) cho từng file được chọn; người dùng sửa lại được trước khi lưu.
- **API** (`/api/v1/personnel`):
  - `GET|POST /employees`, `GET|PUT /employees/{id}`, `GET /employees/code-preview?full_name=`
  - `POST /employees/{id}/documents?doc_type=`, `DELETE /employees/{id}/documents/{doc_id}`
- **Cột không còn dùng:** `personal_email`, `address`, `emergency_contact_*`, `tax_code`, `social_insurance_number`, `education_level`, `marital_status`, `dependents_count` đã gỡ khỏi form, API và Excel, còn giữ trong bảng `employees` để không mất dữ liệu cũ.
- **Sửa hồ sơ:** chỉ System Admin (`PUT /employees/{id}`, cập nhật đúng các trường gửi lên — trường không gửi giữ nguyên). Sửa ngay trên dòng ở bảng danh sách (họ tên, điện thoại, phòng ban, trạng thái) hoặc đầy đủ ở trang chi tiết. HR Admin vẫn thêm nhân viên, quản lý tài liệu, tạo tài khoản.
- **Trang cá nhân `/me`:** mở từ ảnh đại diện + tên ở header; mọi tài khoản xem hồ sơ của chính mình qua `GET /auth/me/profile` (không cần quyền chức năng Hồ sơ nhân sự), chỉ xem. Ảnh đại diện: tự tải lên / đổi / xóa; chọn ảnh xong mở popup căn chỉnh (`AvatarCropModal`: kéo, phóng to / thu nhỏ) rồi mới lưu, backend nén còn 192px (vài KB) và lưu ở `AVATAR_DIR`. Admin đổi ảnh cho nhân viên trong popup sửa hồ sơ.
  - **Quản lý admin** (mục trong Trang cá nhân, chỉ admin chính `admin` thấy): thêm, đổi tên, đặt lại mật khẩu, khóa / mở khóa, xóa các tài khoản System Admin khác qua `/users/admins`. Admin khác có đủ quyền System Admin trừ việc này. Không ai khóa, xóa, đổi tên được admin chính.
- **Phân quyền xem** (mọi popup Phân quyền: chức năng chính, quyền phụ, nhóm tài liệu, từng tài liệu / nhiều tài liệu): chọn theo **phòng ban, chức danh, Zei Level, tài khoản**; thuộc 1 trong 4 là được. Phòng ban đang được phân quyền thì không xóa được.
- **View By** (nút hình mắt cạnh Đăng xuất, mọi System Admin): xem tạm app với tư cách 1 tài khoản, hoặc 1 nhân viên giả định theo phòng ban + chức danh / Zei Level. Chỉ xem, máy chủ lọc theo đúng quyền của người đó và chặn mọi thao tác ghi, không mở trang cá nhân / mật khẩu của người được xem; có dải báo kèm nút Đổi / Thoát. Header `X-View-As`, xem `app/common/view_as.py`.
- **Nhập từ file Excel** (nút **Nhập từ file**, HR + System Admin; `personnel/importer.py`, `EmployeeImportModal.tsx`, `ImportColumnMapping.tsx`): tải lên file .xlsx, chuẩn là file danh sách nhân sự của công ty (file Xuất Excel cũng nhập lại được). (1) `POST /personnel/employees/import/columns` đọc tên cột, tự ghép theo tên chuẩn (`COLUMNS`); màn ghép cột: trái = trường nhân sự, phải = dropdown cột trong file, chọn lại được, bắt buộc ghép đủ cột của các trường bắt buộc (mục A). (2) `POST .../import/preview` đánh giá từng dòng (sẽ thêm / đã có / lỗi), không ghi DB, không lưu file. (3) Trình duyệt gọi `POST .../import/row` lần lượt từng người, xong người này mới tới người khác, kiểm tra trùng lại ngay trước khi ghi; trong lúc chạy màn hình bị khóa và cảnh báo khi rời trang; đứt giữa chừng thì nhập lại, người đã thêm tự bỏ qua. Cột HĐ thử việc, HĐLĐ, Cam kết/bảo mật, Link hồ sơ (link Google Drive, file hoặc thư mục): ngay sau khi thêm mỗi người, `POST /personnel/employees/{id}/import-files` (`personnel/attachments.py`) sao chép file sang thư mục Drive riêng của app và gắn vào hồ sơ, gọi lại được (file trùng loại + tên + dung lượng thì bỏ qua); file lỗi không làm mất hồ sơ, bấm nhập lại để thử tiếp. Link hồ sơ còn lưu vào `employees.records_url` (thông tin nội bộ của HR, nhân viên không thấy). Người đã có: tick chọn để chỉ bổ sung file + link hồ sơ còn thiếu. Không nhập: STT, Mã NV (hệ thống tự sinh). Chức danh chưa có: System Admin nhập thì tự tạo theo cột Zei Level trong file (thiếu Zei Level = lỗi dòng; cấp duyệt mặc định Nhân viên), HR thì báo lỗi dòng đó. Phòng ban chưa có = lỗi dòng. Người thêm mới thiếu hoặc sai trường bắt buộc = lỗi dòng, liệt kê hết lý do trong 1 lần; người đã có trong hệ thống thì vẫn bỏ qua như cũ.
- **Chống trùng nhân sự:** SĐT (so sau khi bỏ dấu cách, +84 → 0) và CCCD không được trùng ở mọi đường ghi (thêm tay, sửa, nhập file); nhập file còn so họ tên + ngày sinh. Đoạn kiểm tra + ghi nằm trong `service.identity_lock(db)` (MySQL GET_LOCK) để 2 người thao tác cùng lúc không tạo trùng.

### 3.4 Chấm công & Nghỉ phép
**Đã triển khai:** ticket nghỉ, workflow 3.4.1, quỹ ngày nghỉ 3.4.2.
- **Workflow:** `app/modules/attendance/service.py`.
  - `WORKFLOW_BY_LEVEL` định nghĩa luồng duyệt.
  - `build_steps()` sinh và kiểm tra các bước khi tạo ticket.
  - `decide()` / `cancel()` xử lý duyệt, từ chối, hủy.
  - Lưu trong bảng `leave_approval_steps`; cấp duyệt ở cột `positions.approval_level`.
- **Quỹ ngày nghỉ:** `app/modules/attendance/balance.py`.
  - `DEFAULT_QUOTAS` là quỹ mặc định; `count_leave_days()` đếm ngày làm việc và phải khớp hàm `countLeaveDays()` ở frontend.
  - Bảng `leave_balances` lưu số ngày được cấp theo nhân viên × năm × loại (unique).
- **API** (`/api/v1/attendance`):
  - **Ticket:** `GET /leave-requests?scope=mine|to_review|all`, `POST /leave-requests`, `POST /leave-requests/{id}/decision`, `POST /leave-requests/{id}/cancel`
  - **Chọn người duyệt:** `GET /leave-requests/workflow`, `GET /approvers?level=&search=`
  - **Quỹ ngày nghỉ:** `GET /leave-balances/me?year=`, `GET /leave-balances?year=` (HR), `PUT /leave-balances/{employee_id}?year=` (HR)
  - **Chấm công:** `GET /records?scope=mine|all`, `POST /check-in/{employee_id}`, `POST /check-out/{employee_id}` (chưa có UI)
- **Chưa làm:** xem mục 5.

### 3.5 Phòng ban & chức danh — ĐÃ TRIỂN KHAI
- Popup `OrgStructureModal` mở từ `/personnel` (link `/master-data` cũ tự chuyển về `/personnel`). Ghi chỉ System Admin.
- API: `/personnel/departments`, `/personnel/positions` (CRUD; chức danh có `level` = Zei Level và `approval_level` = cấp duyệt).
- Bảng quy đổi 70 chức danh → Zei Level user đã duyệt (2026-12-26): `apps/backend/seed_data/positions.json`, gán bằng `scripts/seed_position_levels.py`. Cấp duyệt của cả 70 chức danh đang để **CEO** theo yêu cầu user = đơn nghỉ phép tự được duyệt.

### 3.2 Hợp đồng, 3.3 Phúc lợi, 3.7 Quản trị
- Đã có model và API CRUD cơ bản (`/contracts`, `/benefits/plans`, `/benefits/assignments`, `/users`).
- Frontend của Hợp đồng, Phúc lợi còn là trang chờ (`PlaceholderPage`); Quản trị hệ thống đã bỏ khỏi giao diện.

### Chân trang — ĐÃ TRIỂN KHAI
- `components/layout/Footer.tsx`, gắn trong `PageShell` nên có ở mọi trang thường. Điện thoại: logo + 3 lối tắt (Trang chủ, Cá nhân, Góp ý / báo lỗi). Từ `md`: thêm cột chức năng. Chỉ hiện chức năng người xem được phép vào.

### Tình trạng hệ thống — ĐÃ TRIỂN KHAI
Trang `/admin/status` (chỉ System Admin): kết luận chung tốt / cần chú ý / kém kèm việc nên làm; tốc độ kết nối (thiết bị → máy chủ → database, Google Drive); dung lượng còn lại của ổ đĩa máy chủ và Google Drive; RAM, CPU, thời gian chạy; lịch sao lưu 14 ngày. API `/system-status/server` và `/system-status/drive`. Số liệu đo tại chỗ khi mở trang hoặc bấm Làm mới, không lưu DB, không tự cập nhật ngầm.

### Nhật ký lỗi — ĐÃ TRIỂN KHAI
Trang `/admin/logs` (chỉ System Admin): tự ghi mọi lỗi của backend, giao diện, nhập Excel, Google Drive; giao diện kiểu terminal; lọc theo mức độ, chức năng, nguồn, ngày, tìm theo mã lỗi; chi tiết có gợi ý xử lý, vị trí code, traceback, nút copy. Lưu 6 tháng, đầu tháng tự xóa tháng quá hạn. Quy tắc: CLAUDE.md mục "Nhật ký lỗi".

### Gửi yêu cầu phát triển — loại đề xuất, ảnh minh họa
- **Loại** (bắt buộc khi gửi / sửa, có bộ lọc): Lỗi / Đề xuất cải tiến / Tính năng mong muốn có thêm. Cột `dev_requests.kind`, migration `b4c6d8e0f2a3`; đề xuất cũ để trống loại.
- Form cho đính kèm tối đa 2 ảnh (JPG, PNG, WEBP, mỗi ảnh tối đa 10MB; chọn file, chụp hoặc Ctrl+V), nén rồi lưu trên Google Drive, chỉ người gửi và System Admin xem được. Admin chuyển "Đã xử lý" (có hộp xác nhận) thì ảnh bị xóa vĩnh viễn khỏi Drive. Bảng `dev_request_images`, migration `9c2d51f0a7e4`.

### 3.6 Quản lý tài sản
- Chỉ có box ở trang chủ và trang chờ `/assets`; chưa có backend.

### 3.8 Đào tạo nội bộ — ĐANG TRIỂN KHAI DẦN
- **Quyền:** nút Phân quyền của Đào tạo nội bộ = quyền **quản lý** (toàn quyền câu hỏi, đề thi, kết quả; mặc định System Admin + CEO, danh sách trống = chỉ System Admin). Người khác vẫn thấy và vào được `/training` nhưng chỉ thấy bài và kết quả của chính mình. Ngoài System Admin và CEO, người quản lý chỉ thấy kỳ / đề / kết quả của **kỳ mình tạo** (`survey_scope`, `require_visible_survey`). "Chặn tất cả" = ẩn hẳn với mọi người trừ System Admin. Backend: `MANAGED_MODULE_KEYS`, `require_module_manage`; frontend: `useCanManageTraining`.
- `/training` hiện 3 chức năng quản lý, khai báo ở `features/training/trainingSections.ts`, **Bài cần làm** (`GET /training/my-exams`, chỉ kỳ chưa làm / đang làm dở, mỗi thẻ là 1 kỳ) và **Các kỳ đã tham gia** (`/my-exams/results` + `/my-exams/practice`: số kỳ Đạt / Không đạt / Chờ chấm, tỉ lệ đạt, lọc theo tên, loại, danh mục, thi lại, ngày, kết quả), thêm ô **Lưu trữ** cho người được phân quyền xem. Kỳ hiện khi đang Công khai, có đề sẵn sàng và tài khoản có trong danh sách thi; bấm thẻ để làm bài / làm tiếp.
- **Ngân hàng câu hỏi** (`/training/questions`, chỉ người quản lý, kể cả đọc): bảng STT, mã, nội dung, loại, danh mục, độ khó (Dễ / Trung bình / Khó); tìm, lọc, thêm, sửa, xóa; không cho trùng nội dung. Mã `CH0001` suy từ id tự tăng: không trùng, không cấp lại. 4 loại: Tự luận (không phương án, gợi ý đáp án tùy chọn), 1 đáp án (2-6 phương án, 1 đúng), Nhiều đáp án (3-6 phương án, từ 2 đúng, ít nhất 1 sai), Đúng / Sai (phương án hệ thống sinh); phương án + đáp án lưu ở `question_options`, quy tắc ở `check_options` (backend) và `checkChoiceOptions` (frontend). Nút Danh mục: thêm / đổi tên / xóa, xóa thì câu hỏi chuyển sang "Khác". Nhập từ Excel (file mẫu có trang **Hướng dẫn** đầu tiên mô tả cấu trúc file, từng cột, quy tắc từng loại câu hỏi, lỗi hay gặp và tóm tắt cho AI soạn câu hỏi; bộ đọc lấy trang "Câu hỏi"; xem trước từng dòng, tự tạo danh mục mới). Chưa làm: điền từ, sắp xếp, tình huống, ảnh, giải thích đáp án. API làm bài không được trả `is_correct`. Câu mẫu: `scripts/seed_questions.py`.
- **Khảo sát đánh giá nội bộ** (`/training/exams`, chỉ người quản lý; trước đây là "Ngân hàng đề thi"): trên cùng là bảng **Kỳ khảo sát**, dưới là bảng **Đề thi**.
  - **Kỳ khảo sát** (`exam_surveys`, mã `KS0001`, API `survey_router.py`, trang chi tiết `/training/surveys/:id`): giữ **toàn bộ cấu hình thi**: người thi (`exam_survey_candidates`), trạng thái Bản nháp / Công khai, hạn làm bài, thi 1 lần / thi lại, số phút, % đạt. Bảng kỳ: cột Danh mục (danh mục của các đề trong kỳ, có thể nhiều), tìm theo mã / tên, lọc theo danh mục (kỳ có ít nhất 1 đề thuộc danh mục) và khoảng ngày tạo (tính trọn ngày), **10 / 20 / 30 / 50 kỳ mỗi trang** (mặc định 10; bảng đề cũng chọn 10 / 20 / 30 / 50), tham số trên URL tiền tố `ks_`.
  - **Tạo kỳ khảo sát** = chọn loại đề → nhập tên kỳ + cùng các ô của form tạo đề cũ (danh mục, số câu Dễ / Trung bình / Khó, **tỉ lệ tự luận / trắc nghiệm**, số đề 1-50, số phút, % đạt, hạn, số lần thi); sinh kỳ (Bản nháp) kèm các đề tên "<tên kỳ> - Đề 01...". **Đề chỉ tạo được trong 1 kỳ** (không còn nút Tạo đề thi riêng): nút "Thêm đề" trong kỳ sinh tiếp, đánh số nối tiếp.
  - **Công khai kỳ** khi `survey_publish_errors` trống (khớp `surveyPublishErrors` ở `types/exam.ts`): có ít nhất 1 đề **sẵn sàng** (đủ số câu yêu cầu + mọi câu có điểm, `is_ready`), có người thi, có hạn chưa qua. Đề chưa sẵn sàng thì chờ, không được giao. Không cho sửa / xóa / đổi điểm khiến kỳ đang công khai còn 0 đề sẵn sàng (`_keep_publishable`).
  - **Khóa kỳ:** đã có người làm thì khóa số phút, % đạt, thi lại (409) để kết quả các lượt so được với nhau; vẫn đổi được tên, hạn, trạng thái, thêm người thi, thêm đề. **Khóa đề:** đề đã có người làm thì khóa câu hỏi, điểm, số câu; muốn đổi thì nhân bản (bản sao nằm cùng kỳ).
  - **Đề thi:** chỉ còn tên, danh mục, số câu yêu cầu (`target_question_count`, đề thiếu có nút "Bổ sung câu hỏi"), điểm từng câu (tối đa 2 số lẻ, đặt nhanh theo độ khó). Câu chọn ngẫu nhiên, ưu tiên câu ít dùng trong cùng đợt; độ khó thiếu câu thì bù bằng độ khó khác **cùng danh mục** (`plan_counts`), mọi trường hợp đều có thông báo. Mã theo loại: Lý thuyết `LT0001`, Thực hành `TH0001` (chưa làm). Đề lưu **bản sao** câu hỏi (`exam_questions`). Người thi chọn bằng cách lọc theo cơ sở / phòng ban, chức danh, Zei Level, trạng thái, thâm niên; người vào sau không tự được thêm.
  - **Kỳ đánh giá thực hành** (Tạo kỳ khảo sát → Đánh giá thực hành → trang riêng `/training/practice/new`): tên, danh mục, % đạt, checklist tiêu chí (1-100 tiêu chí, mỗi tiêu chí 0,01-1000 điểm, sắp xếp lên / xuống). Lưu nháp hoặc Lưu và công khai. Trong bảng kỳ: nền `brand-50`, vạch trái navy, nhãn Thực hành, nút **Đánh giá** khi đang công khai. Trang đánh giá (`/training/practice/:id/evaluate`): bước 1 chọn tài khoản (danh sách tài khoản đang hoạt động) hoặc **nhập tay** họ tên + cơ sở / phòng ban; bước 2 tích tiêu chí đạt, điểm / % / Đạt cập nhật ngay, nhận xét; lưu xong chọn Đánh giá người khác / Chấm lại người này. Bảng `practice_criteria`, `practice_evaluations` (chốt điểm, tổng điểm, % đạt lúc chấm), `practice_evaluation_items`. Đã có lượt chấm thì khóa tiêu chí, điểm, % đạt (409). Migration `89a7eb51a0bc` (kèm `exam_surveys.kind`, `category_id`, `published_at`).
  - **Danh mục riêng cho kỳ thực hành** (bảng `practice_categories`, migration `283d556721eb`; kỳ cũ chuyển sang danh mục cùng tên): ô chọn danh mục trên trang kỳ thực hành cho thêm / đổi tên / xóa ngay trong danh sách xổ xuống, kèm số kỳ mỗi danh mục; "Khác" mặc định không sửa / xóa được, nhận kỳ của danh mục bị xóa. API `GET|POST /training/practice/categories`, `PUT|DELETE /training/practice/categories/{id}`. Bảng kỳ lọc `practice_category_id`.
  - **Lọc theo ngày, mặc định tháng hiện tại**: bảng Kỳ (ngày tạo), bảng Đề (ngày tạo, `created_from/created_to`), Kết quả đánh giá (ngày thực hiện = lần đầu công khai, `performed_from/performed_to`, giờ VN tính trọn ngày). Dòng phụ đề ghi khoảng đang lọc; nút "Tháng này", "Bỏ lọc", "Xem tất cả thời gian" khi rỗng.
  - **Chọn nhiều dòng (cột ô tick) để thao tác hàng loạt**, tối đa 200 dòng / lần: Ngân hàng câu hỏi (đổi danh mục, đổi độ khó, xóa vĩnh viễn - phải gõ XÓA), bảng Kỳ (công khai các kỳ nháp, chuyển các kỳ đang công khai về nháp, xóa vào Lưu trữ), bảng Đề (xóa vào Lưu trữ), Kết quả đánh giá (xuất Excel các kỳ đã tick: trang "Tổng hợp" mỗi kỳ 1 dòng, trang "Chi tiết" mỗi người 1 dòng lấy lần tốt nhất, áp cùng bộ lọc người đang bật). Mỗi dòng kiểm tra như thao tác lẻ: kỳ chưa đủ điều kiện công khai, đề cuối cùng còn dùng được của kỳ đang công khai... thì bỏ qua và báo lý do từng dòng, các dòng khác vẫn làm; có dòng bị bỏ qua thì ghi Nhật ký lỗi. API: `POST /training/questions/bulk-delete|bulk-update`, `POST /training/surveys/bulk-status|bulk-archive`, `POST /training/exams/bulk-archive`, `GET /training/results/export?survey_id=...`.
  - Migration `b1d7ec3a27a7`: mỗi đề cũ thành 1 kỳ riêng (chép cấu hình, người thi, bài làm sang kỳ) rồi bỏ các cột cấu hình khỏi `exams`, bỏ bảng `exam_candidates`.
- **Làm bài** (`/training/my-exams/:id`, toàn màn hình, ưu tiên điện thoại; bảng `exam_attempts`, API `attempt_router.py`):
  - `:id` là **id kỳ khảo sát**. Trang giới thiệu → Bắt đầu làm bài → kết quả. Bấm bắt đầu thì máy chủ **chọn ngẫu nhiên 1 đề sẵn sàng của kỳ** (`pick_exam`); **thứ tự câu và thứ tự phương án** xáo riêng cho từng người, từng lần (`question_order`, `option_order`).
  - **Số lần thi** (`exam_surveys.allow_retake`): Thi 1 lần (mặc định) hoặc Được thi lại không giới hạn tới khi hết hạn. Thi lại ưu tiên **đề chưa làm** trong kỳ; làm hết thì **quay vòng** đề đã làm ít nhất, tránh đề vừa làm (user chốt). Mỗi lần 1 dòng `exam_attempts` (`survey_id` + `attempt_no`, DB chặn trùng, lưu `exam_id` đã nhận), lấy **kết quả có % cao nhất** (các đề có thể khác tổng điểm).
  - **Xem lại bài** (`/training/my-exams/:id/review`) sau khi nộp: đánh dấu câu đúng / sai, câu sai hiện đáp án đúng. Đề còn thi lại được thì phải xác nhận cảnh báo trước; đã xem (`reviewed_at`) là **không thi lại được nữa** (máy chủ chặn, không chỉ giao diện).
  - **Số lần rời màn hình** (`leave_count`: chuyển tab, sang ứng dụng khác, thoát trang) chỉ để quản lý tham khảo ở Kết quả đánh giá, không ảnh hưởng điểm. Người thi được báo trước ở trang giới thiệu.
  - **Máy chủ giữ giờ** (`deadline_at` chốt lúc bắt đầu). Câu trả lời tự lưu từng câu; thoát ra, rớt mạng vẫn làm tiếp được, đồng hồ vẫn chạy. Hết giờ máy người thi tự nộp (ân hạn 15 giây cho mạng chậm); tắt máy thì `close_expired` chốt bằng các câu đã lưu khi có người mở danh sách / kết quả.
  - Nút Nộp bài chỉ hiện khi đã trả lời hết (backend cũng chặn). **Dừng thi = nộp giấy trắng: 0%, không đạt**, kể cả câu đã chọn (vẫn giữ trong `answers`). Cả 2 nút đều hỏi xác nhận.
  - Chấm: câu nhiều đáp án phải chọn đủ và đúng hết. Đạt khi điểm ≥ `pass_percent`% tổng điểm; % hiện ra làm tròn xuống 1 số lẻ. Kết quả chốt lúc nộp. API làm bài không trả đáp án đúng, chỉ API xem lại bài mới trả.
  - **Hạn làm bài** (`exam_surveys.due_date`, bắt buộc khi tạo / công khai, tính hết ngày theo giờ VN): qua hạn thì người chưa làm vẫn thấy đề nhưng ghi "Kỳ thi đã quá hạn", không bắt đầu được; thêm 1 ngày nữa (`OVERDUE_VISIBLE`) thì đề ẩn khỏi "Đề thi của tôi". Ai đã bắt đầu trước hạn vẫn làm nốt đủ thời gian; kết quả đã thi vẫn xem được ở "Kết quả của tôi". Quản lý gia hạn được cả khi đã có người thi (kỳ hiện lại). Kỳ chưa đặt hạn (NULL) = không giới hạn cho tới lần lưu sau.
  - Kỳ về Bản nháp giữa chừng: người đang làm vẫn làm nốt, người chưa làm không vào được.
- **Lưu trữ** (`/training/exams/archive`, 2 tab Kỳ khảo sát / Đề thi): xóa kỳ hoặc đề = chuyển vào Lưu trữ (`archived_at`), không mất dữ liệu, kết quả đã thi vẫn xem được. Xóa kỳ thì các đề đi theo kỳ, khôi phục kỳ là các đề về theo; khôi phục 1 đề thì đề về kỳ của nó. Quyền xem `training-archive` (mặc định System Admin + CEO, phải là người quản lý Đào tạo); khôi phục chỉ System Admin. Migration `a3b5c7d9e1f2`.
- **Kết quả đánh giá** (`/training/results`): **theo kỳ khảo sát**, mỗi người 1 kết quả (lượt % cao nhất, kèm mã đề của lượt đó); người thi nhiều lần có nút **Lịch sử N lần thi** mở popup từng lượt (đề, thời gian, câu đúng, điểm, cách kết thúc, số lần rời màn hình, đánh dấu lượt được tính). Người thi cũng có nút này ở màn kết quả của mình (`AttemptHistoryModal` dùng chung). Lọc theo người thi, cơ sở / phòng ban, chức danh, Zei Level, kết quả; người quản lý thấy các kỳ công khai (và kỳ đã về nháp nhưng có người làm) kèm tỉ lệ đã làm, bấm vào xổ ra từng người: % đạt được, Đạt / Không đạt / Đang làm / Chưa làm (API `results_router.py`). Người khác chỉ thấy các kỳ mình đã thi (`GET /training/my-exams/results`). Mỗi thẻ kỳ ghi: danh mục, **đối tượng** (chức danh / cơ sở của người trong kỳ, nhiều người trước), **ngày thực hiện** = lần đầu bấm Công khai (`published_at`; kỳ công khai trước khi có cột này lấy ngày tạo). Kỳ thực hành: số hiển thị là tỉ lệ người đạt; xổ ra từng người (tài khoản hoặc nhập tay) với lần tốt nhất và lịch sử từng lần chấm, chi tiết tiêu chí (`GET /training/results/practice/{id}`).
  - **Khóa kỳ:** nút ổ khóa trên từng dòng của bảng kỳ và trong menu trang chi tiết (`PUT /training/surveys/{id}/lock`). Đang khóa: không bắt đầu thi, thi lại, hay chấm thêm (kỳ thực hành) được; bài đang làm dở được làm nốt; kết quả đã có vẫn xem được. Migration `f8b0d2e4a6c7`.
  - **Chấm tự luận:** kỳ có bài chờ chấm có viền vàng + nhãn "Cần chấm tự luận" trên thẻ của kỳ đó ở Kết quả đánh giá, còn ở trang Đào tạo thì thẻ Kết quả đánh giá (`GET /training/results/grading-queue`) đổi sang nền vàng gold kèm số bài; bấm mở thẻ kỳ ra danh sách người, bấm từng người xổ câu hỏi + câu trả lời, chấm Đạt / Không đạt từng câu. Bài chưa chấm xong có kết quả **Chờ chấm** (`exam_attempts.passed` NULL). Migration `e7a9c1d3f5b6`.
  - **Theo nhân sự:** mỗi người kèm mọi kỳ đã tham gia (`GET /training/results/by-person`), tick để xuất Excel (`/by-person/export`), mặc định cả năm hiện tại. Theo kỳ: xóa (Lưu trữ) từng kỳ hoặc hàng loạt, lọc kỳ trong Lưu trữ. Mỗi trang 20 / 30 / 50 dòng.

### Migration Alembic
Theo thứ tự trong `apps/backend/alembic/versions/`:
1. `18df025ee786` — initial schema
2. `e36ad726a81a` — `employee_code_registry` (tự đăng ký các mã đã có)
3. `cd2ed3d3ef7b` — `leave_approval_steps` + `positions.approval_level`
4. `b8896a044899` — `leave_balances` theo loại nghỉ (thêm `leave_type` + unique, bỏ `used_days`)

## 6.4. Dữ liệu test & công cụ dev

**Seed dữ liệu test** (chỉ dùng ở dev; chạy lại nhiều lần vẫn an toàn — đã có dữ liệu thì tự bỏ qua):
```bash
docker compose exec backend python scripts/seed_test_data.py
```

Dữ liệu thử Đào tạo nội bộ có câu tự luận (chỉ chạy được ở local, `--clean` để xóa): `python scripts/seed_training_essay.py`.

| Nhóm | Số lượng | Tài khoản (tài khoản = mã NV, mật khẩu `Test@123`) |
|---|---|---|
| Nhân viên | 10 | IT: `huyhq1`, `lanvt`, `longdv`, `khoakv` · Kế toán: `sonmv`, `thaoct`, `tambt` · Kinh doanh: `namnv`, `oanhdt`, `longdv1` |
| Trưởng phòng | 3 | `ducpm` (IT), `quyentt` (Kế toán), `maidt` (Kinh doanh) |
| Giám đốc | 2 | `annv` (Kinh doanh → quản lý `maidt`), `hangvt` (Vận hành → quản lý `ducpm`, `quyentt`, HR) |
| CEO | 1 | `khaitm` |
| HR | 1 | `binhtt` (role `hr_admin`, cấp duyệt Nhân viên, báo cáo thẳng GĐ `hangvt`) |
| Admin | 1 | `admin` (tạo bởi `scripts/seed.py`, mật khẩu = `ADMIN_INITIAL_PASSWORD` trong `.env`) |

**Các dữ liệu khác trong seed:**
- 15 ticket nghỉ ở đủ trạng thái của workflow.
- Quỹ ngày nghỉ mặc định cho năm nay và năm sau.
- Hợp đồng, phúc lợi, chấm công 10 ngày làm việc gần nhất.
- **Mã `huyhq` được đánh dấu "đã từng cấp"** để test quy tắc không cấp lại mã, nên Hoàng Quốc Huy nhận mã `huyhq1`.

**Reset dữ liệu:** `docker compose down -v` → `docker compose up -d` → chạy lại lệnh seed.

**Nút "Dev · đổi tài khoản" ở chân trang (TẠM THỜI):**
- File: `src/components/layout/DevRoleSwitcher.tsx`. Chỉ hiện khi chạy dev.
- Tìm và chọn bất kỳ tài khoản đang hoạt động nào trong DB, vào ngay không cần mật khẩu của người đó, bỏ qua màn bắt đổi mật khẩu lần đầu.
- API `/dev-tools` (`app/modules/dev_tools/`) chỉ được gắn khi `APP_ENV=local`, và đòi mật khẩu admin local (`VITE_DEV_ADMIN_PASSWORD` trong `.env`).
- **Xóa file này, thư mục `dev_tools` và dòng `<DevRoleSwitcher />` trong `PageShell.tsx` khi hoàn thiện app.**

## 6.5. Dựng lại môi trường trên máy mới (sau khi `git pull`)

```bash
# 1. Cài và bật Docker Desktop.
# 2. Tạo .env ở gốc repo (KHÔNG có trong git vì chứa secret):
cp .env.example .env
# Sinh secret MỚI, không dùng lại giá trị mẫu:
python -c "import secrets; print(secrets.token_urlsafe(48))"   # -> SECRET_KEY
python -c "import secrets; print(secrets.token_urlsafe(24))"   # -> MYSQL_ROOT_PASSWORD
python -c "import secrets; print(secrets.token_urlsafe(24))"   # -> MYSQL_PASSWORD (sửa luôn DATABASE_URL cho khớp)

# 3. Nếu cổng 8000/5173/3306/8080 bị project khác chiếm: đổi BACKEND_PORT/FRONTEND_PORT/MYSQL_PORT
#    trong .env (sửa VITE_API_URL cho khớp BACKEND_PORT). Không dừng container của project khác.

# 4. Dựng stack (backend tự chạy `alembic upgrade head` + seed admin mặc định):
docker compose up -d --build

# 5. (Tùy chọn) Seed dữ liệu test - xem mục 6.4.

# 6. Kiểm tra:
#    Frontend http://localhost:5173 · API docs http://localhost:8000/docs · Adminer http://localhost:8080
```

Không chạy `Base.metadata.create_all()`. Toàn bộ schema được tạo bằng `alembic upgrade head` từ thư mục `alembic/versions/`.

## 6.6. Vấn đề đã gặp và cách xử lý (tránh debug lại)
- **`password cannot be longer than 72 bytes`:** do `passlib` 1.7.4 xung khắc với `bcrypt>=4.1`. Đã ghim `bcrypt==4.0.1` trong `requirements.txt`, không gỡ dòng ghim này.
- **`ImportError: email-validator is not installed`:** cần `email-validator==2.2.0` trong `requirements.txt`.
- **`failed to locate a name ('Employee')` khi chạy script độc lập:** script phải import `app.db.base` (nạp toàn bộ model) trước khi query.
- **Hot reload frontend không ăn khi chạy Docker trên Windows:** bind mount không phát sự kiện thay đổi file. Đã bật `server.watch.usePolling` trong `apps/frontend/vite.config.ts`.
- **Gõ tiếng Việt có dấu trong `curl` trên Git Bash (Windows) bị hỏng ký tự:** đây là lỗi encoding của terminal, không phải lỗi code. Khi test API có dữ liệu tiếng Việt, chạy script Python *bên trong* container backend.
- **Log `Can't connect to MySQL server on 'db'` ngay sau `docker compose up`:** backend khởi động trước khi MySQL sẵn sàng, sẽ tự thử lại. Bình thường, không cần xử lý.

## 6.7. Việc còn thiếu để deploy lên hosting thật
Chi tiết trong `DEPLOYMENT.md`. Tóm tắt:
- Chưa có object storage cho file upload (đang lưu đĩa cục bộ).
- Chưa tách "release command" (migration) khỏi "start command".
- Chưa đổi mật khẩu admin mặc định.
- Phải gỡ nút "Dev · đổi tài khoản" trước khi phát hành.
