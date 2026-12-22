import type { ApprovalLevel, Role } from "@/types/auth";

export type Gender = "male" | "female" | "other";
export type EmployeeStatus = "active" | "on_leave" | "terminated";

export const GENDER_LABELS: Record<Gender, string> = {
  male: "Nam",
  female: "Nữ",
  other: "Khác",
};

export const STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: "Đang làm việc",
  on_leave: "Đang nghỉ",
  terminated: "Đã nghỉ việc",
};

export interface Department {
  id: number;
  name: string;
  code: string;
}

export interface Position {
  id: number;
  title: string;
  approval_level: ApprovalLevel;
}

// Phải khớp EmployeeDocumentType ở backend (app/modules/personnel/schemas.py)
export type DocumentType = "employment_contract" | "contract_appendix" | "other";

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  employment_contract: "Hợp đồng lao động",
  contract_appendix: "Phụ lục hợp đồng",
  other: "Tài liệu khác",
};

/** File lưu riêng tư trên Google Drive - xem/tải qua API có kiểm tra quyền (không có link công khai) */
export interface EmployeeDocument {
  id: number;
  doc_type: DocumentType;
  file_name: string;
  file_size: number | null;
  uploaded_at: string;
}

// Phải khớp MaritalStatus ở backend (app/modules/personnel/schemas.py)
export type MaritalStatus = "single" | "married" | "divorced" | "widowed";

export const MARITAL_STATUS_LABELS: Record<MaritalStatus, string> = {
  single: "Độc thân",
  married: "Đã kết hôn",
  divorced: "Ly hôn",
  widowed: "Góa",
};

/** Trường hồ sơ chuẩn Việt Nam - không bắt buộc */
export interface EmployeeProfileFields {
  permanent_address: string | null;
  id_issue_date: string | null;
  id_issue_place: string | null;
  tax_code: string | null;
  social_insurance_number: string | null;
  bank_account_number: string | null;
  bank_name: string | null;
  education_level: string | null;
  major: string | null;
  marital_status: MaritalStatus | null;
  dependents_count: number | null;
}

/** Quyền của người đang đăng nhập trong Hồ sơ nhân sự */
export interface PersonnelPermissions {
  can_view_detail: boolean;
  can_view_files: boolean;
  can_export: boolean;
  can_manage: boolean;
  is_admin: boolean;
}

export interface EmployeeStats {
  total: number;
  active: number;
  on_leave: number;
  joined_this_month: number;
  left_this_month: number;
}

/** Lọc nhanh theo thẻ thống kê */
export type EmployeePeriod = "joined_month" | "left_month";

/** Các trường nhạy cảm (CCCD, ngân hàng...) là null nếu người xem không có quyền xem chi tiết */
export interface Employee extends EmployeeProfileFields {
  id: number;
  employee_code: string;
  full_name: string;
  company_email: string | null;
  personal_email: string | null;
  phone: string | null;
  national_id: string | null;
  gender: Gender | null;
  date_of_birth: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  department_id: number | null;
  position_id: number | null;
  manager_id: number | null;
  start_date: string | null;
  status: EmployeeStatus;
  termination_date: string | null;
  termination_reason: string | null;
  /** null = chưa có tài khoản đăng nhập liên kết */
  user_id: number | null;
  /** Tài khoản còn mở không; null = chưa có tài khoản */
  account_active: boolean | null;
  /** null = chưa có ảnh đại diện */
  avatar_version: string | null;
  document_count: number;
  department: { id: number; name: string } | null;
  position: { id: number; title: string } | null;
  contract_document: EmployeeDocument | null;
  /** Toàn bộ tài liệu đính kèm, mới nhất lên đầu */
  documents: EmployeeDocument[];
}

/** Response của tạo nhân viên / tạo tài khoản - temp_password chỉ có đúng 1 lần ngay sau khi tạo */
export interface EmployeeCreateResult extends Employee {
  temp_password: string | null;
}

/** 1 dòng trong ô chọn nhân sự (Quản lý trực tiếp) */
export interface EmployeeOption {
  id: number;
  employee_code: string;
  full_name: string;
  account_email: string | null;
  position_title: string | null;
}

export interface EmployeePage {
  items: Employee[];
  total: number;
  page: number;
  page_size: number;
}

export interface EmployeeFormValues {
  full_name: string;
  company_email: string;
  national_id: string;
  gender: Gender | "";
  date_of_birth: string;
  phone: string;
  personal_email: string;
  address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  department_id: string;
  position_id: string;
  /** id quản lý trực tiếp dạng chuỗi, "" = không có */
  manager_id: string;
  start_date: string;
  permanent_address: string;
  id_issue_date: string;
  id_issue_place: string;
  tax_code: string;
  social_insurance_number: string;
  bank_account_number: string;
  bank_name: string;
  education_level: string;
  major: string;
  marital_status: MaritalStatus | "";
  dependents_count: string;
  termination_date: string;
  termination_reason: string;
  /** Trạng thái làm việc - chỉ sửa ở form sửa hồ sơ, tạo mới luôn là Đang làm việc */
  status: EmployeeStatus;
  /** Vai trò tài khoản - chỉ áp dụng khi có company_email */
  role: Role;
}

export type SortBy =
  | "full_name"
  | "employee_code"
  | "company_email"
  | "phone"
  | "department"
  | "status"
  | "document_count"
  | "start_date";

/** Các cột của bảng Hồ sơ nhân sự sắp xếp được, theo thứ tự hiển thị */
export const SORT_LABELS: Partial<Record<SortBy, string>> = {
  full_name: "Họ tên",
  employee_code: "Mã NV",
  company_email: "Email",
  phone: "Điện thoại",
  department: "Phòng ban",
  status: "Trạng thái",
  document_count: "Tài liệu",
};
export type SortDir = "asc" | "desc";
