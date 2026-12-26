import type { Role } from "@/types/auth";

export interface ModuleConfig {
  /** Mã chức năng - PHẢI khớp MODULE_KEYS ở backend (app/common/access.py) để phân quyền hoạt động */
  key: string;
  title: string;
  /** Tên rút gọn dưới icon ở màn điện thoại (tối đa 2 dòng ngắn) */
  shortTitle: string;
  description: string;
  path: string;
  icon:
    | "personnel"
    | "contracts"
    | "benefits"
    | "attendance"
    | "users"
    | "database"
    | "assets"
    | "documents"
    | "training"
    | "lightbulb";
  /** Vai trò được phép truy cập, khớp bảng phân quyền SRS mục 2.1 */
  roles: Role[];
  /** Thẻ nổi bật (nền navy) ở trang chủ */
  highlight?: boolean;
  /** Chưa phân quyền ai = chỉ System Admin xem được (khớp ADMIN_DEFAULT_MODULE_KEYS ở backend) */
  adminOnlyByDefault?: boolean;
}

export const MODULES: ModuleConfig[] = [
  {
    key: "personnel",
    title: "Hồ sơ nhân sự",
    shortTitle: "Nhân sự",
    description: "Thông tin cá nhân, công việc, tài liệu đính kèm của toàn bộ nhân viên.",
    path: "/personnel",
    icon: "personnel",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
    adminOnlyByDefault: true,
  },
  {
    key: "benefits",
    title: "Phúc lợi",
    shortTitle: "Phúc lợi",
    description: "Danh mục phúc lợi công ty, đăng ký và lịch sử sử dụng.",
    path: "/benefits",
    icon: "benefits",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
  },
  {
    key: "attendance",
    title: "Chấm công & Nghỉ phép",
    shortTitle: "Chấm công, nghỉ phép",
    description: "Check-in/out, đăng ký nghỉ phép năm, nghỉ ốm, ngủ bù, thai sản.",
    path: "/attendance",
    icon: "attendance",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
  },
  {
    // Placeholder - chưa có backend, chờ phát triển sau
    key: "assets",
    title: "Quản lý tài sản",
    shortTitle: "Tài sản",
    description: "Theo dõi tài sản, thiết bị cấp phát cho nhân viên, bàn giao và thu hồi.",
    path: "/assets",
    icon: "assets",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
  },
  {
    // Placeholder - chưa có backend, chờ phát triển sau
    key: "documents",
    title: "Tài liệu văn bản ban hành",
    shortTitle: "Tài liệu",
    description: "Quy chế, quy định, quyết định và thông báo nội bộ được công ty ban hành.",
    path: "/documents",
    icon: "documents",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
  },
  {
    // Phân quyền = quyền QUẢN LÝ; ai cũng vào được để xem đề thi của mình (MANAGED_MODULE_KEYS ở backend)
    key: "training",
    title: "Đào tạo nội bộ",
    shortTitle: "Đào tạo",
    description: "Bài thi đánh giá kiến thức, đào tạo nhân viên.",
    path: "/training",
    icon: "training",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
    adminOnlyByDefault: true,
  },
  {
    key: "users",
    title: "Quản trị hệ thống",
    shortTitle: "Quản trị",
    description: "Phân quyền người dùng, cấu hình chung và bảo mật truy cập.",
    path: "/admin/users",
    icon: "users",
    roles: ["system_admin"],
  },
  {
    // Luôn để CUỐI danh sách, thẻ nổi bật. Khớp "dev-requests" trong MODULE_KEYS (backend)
    key: "dev-requests",
    title: "Gửi yêu cầu phát triển",
    shortTitle: "Gửi yêu cầu",
    description: "Đề xuất tính năng mới, báo lỗi hoặc góp ý cải tiến gửi tới quản trị viên phát triển.",
    path: "/dev-requests",
    icon: "lightbulb",
    roles: ["employee", "line_manager", "hr_admin", "system_admin"],
    highlight: true,
  },
];
