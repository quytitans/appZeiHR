export type Role = "employee" | "line_manager" | "hr_admin" | "system_admin";

/** Cấp trong luồng duyệt đơn - gắn theo Chức danh, độc lập với Role (RBAC) */
export type ApprovalLevel = "staff" | "department_head" | "director" | "ceo";

export const APPROVAL_LEVEL_LABELS: Record<ApprovalLevel, string> = {
  staff: "Nhân viên",
  department_head: "Trưởng phòng",
  director: "Giám đốc",
  ceo: "CEO",
};

export interface MyEmployee {
  id: number;
  employee_code: string;
  full_name: string;
  /** Tên chức danh trong hồ sơ nhân sự */
  position_title: string | null;
  approval_level: ApprovalLevel;
  avatar_version: string | null;
}

export interface AuthUser {
  id: number;
  /** Tài khoản đăng nhập: mã NV (vd "tambt"); tài khoản hệ thống đặt tay */
  username: string;
  role: Role;
  is_active: boolean;
  /** Còn dùng mật khẩu mặc định -> bắt buộc đổi trước khi dùng app */
  must_change_password: boolean;
  /** Hồ sơ nhân viên gắn với tài khoản; null với tài khoản hệ thống (vd admin) */
  employee: MyEmployee | null;
}

/** Vai trò gán được cho nhân viên; system_admin chỉ cấp tay (khớp AssignableRole ở backend) */
export const ASSIGNABLE_ROLES: Role[] = ["employee", "line_manager", "hr_admin"];

export const ROLE_LABELS: Record<Role, string> = {
  employee: "Nhân viên",
  line_manager: "Quản lý trực tiếp",
  hr_admin: "Quản trị nhân sự",
  system_admin: "Quản trị hệ thống",
};
