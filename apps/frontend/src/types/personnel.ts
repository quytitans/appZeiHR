import type { ApprovalLevel } from "@/types/auth";

export type Gender = "male" | "female" | "other";
/** "probation" tự tính từ thông tin thử việc (xem isOnProbation), không chọn tay */
export type EmployeeStatus = "active" | "probation" | "terminated";

export const GENDER_LABELS: Record<Gender, string> = {
  male: "Nam",
  female: "Nữ",
  other: "Khác",
};

export const STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: "Đang làm việc",
  probation: "Đang thử việc",
  terminated: "Đã nghỉ việc",
};

/** Zei Level, chọn riêng cho từng nhân viên, chỉ để hiển thị / lọc - khác ApprovalLevel (cấp duyệt đơn nghỉ). Từ thấp đến cao,
 *  phải khớp PositionLevel ở backend (app/models/personnel.py) */
export type PositionLevel = "staff" | "team_lead" | "department_head" | "director" | "ceo";

export const POSITION_LEVEL_LABELS: Record<PositionLevel, string> = {
  staff: "Nhân viên",
  team_lead: "Trưởng nhóm",
  department_head: "Trưởng phòng",
  director: "Giám đốc",
  ceo: "CEO",
};
export const POSITION_LEVELS = Object.keys(POSITION_LEVEL_LABELS) as PositionLevel[];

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
export type DocumentType =
  | "probation_contract"
  | "employment_contract"
  | "confidentiality"
  | "profile"
  // 2 loại cũ: không còn cho tải lên mới, chỉ để hiện file đã có
  | "contract_appendix"
  | "other";

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  probation_contract: "HĐ thử việc",
  employment_contract: "HĐLĐ",
  confidentiality: "Cam kết/bảo mật",
  profile: "Link hồ sơ",
  contract_appendix: "Phụ lục hợp đồng",
  other: "Tài liệu khác",
};

/** Các loại file tải lên được, theo cột trong file nhân sự */
export const UPLOAD_DOCUMENT_TYPES: DocumentType[] = ["probation_contract", "employment_contract", "confidentiality", "profile"];

/** File lưu riêng tư trên Google Drive - xem/tải qua API có kiểm tra quyền (không có link công khai) */
export interface EmployeeDocument {
  id: number;
  doc_type: DocumentType;
  file_name: string;
  file_size: number | null;
  uploaded_at: string;
}

// Các kiểu dưới đây phải khớp kiểu cùng tên ở backend (app/modules/personnel/schemas.py)
export type ProbationStatus = "in_progress" | "passed" | "failed";
export const PROBATION_STATUS_LABELS: Record<ProbationStatus, string> = {
  in_progress: "Đang thử việc",
  passed: "Đạt",
  failed: "Không đạt",
};

export type SignedStatus = "signed" | "unsigned";
export const SIGNED_STATUS_LABELS: Record<SignedStatus, string> = { signed: "Đã ký", unsigned: "Chưa ký" };

export type SocialInsuranceStatus = "active" | "inactive";
export const SOCIAL_INSURANCE_STATUS_LABELS: Record<SocialInsuranceStatus, string> = {
  active: "Đang đóng",
  inactive: "Chưa đóng",
};

/** Bảng kiểm hồ sơ giấy (các cột "HS - ..." trong file nhân sự) */
export type RecordStatus = "complete" | "missing";
export const RECORD_STATUS_LABELS: Record<RecordStatus, string> = { complete: "Đủ", missing: "Thiếu" };

export const EMPLOYEE_RECORD_LABELS = {
  hs_national_id: "HS - CCCD",
  hs_resume: "HS - Sơ yếu lý lịch",
  hs_health_certificate: "HS - Giấy khám sức khỏe",
  hs_degree: "HS - Bằng cấp/chứng chỉ",
  hs_birth_certificate: "HS - Giấy khai sinh",
  hs_residence: "HS - Xác nhận cư trú",
  hs_job_application: "HS - Đơn xin việc",
} as const;
export type EmployeeRecordKey = keyof typeof EMPLOYEE_RECORD_LABELS;

/** Giấy tờ HR tự thêm ngoài các loại trên, riêng từng nhân viên. status null = chưa chọn */
export interface ExtraRecord {
  name: string;
  status: RecordStatus | null;
}
/** Khớp MAX_EXTRA_RECORDS và ExtraRecord.name ở backend */
export const MAX_EXTRA_RECORDS = 30;
export const EXTRA_RECORD_NAME_MAX = 100;

/** Trường hồ sơ theo file danh sách nhân sự của công ty - không bắt buộc */
export interface EmployeeProfileFields {
  /** Email liên hệ (gmail...), không dùng để đăng nhập */
  email: string | null;
  permanent_address: string | null;
  id_issue_date: string | null;
  id_issue_place: string | null;
  bank_account_number: string | null;
  bank_name: string | null;
  major: string | null;
  facebook_url: string | null;
  probation_days: number | null;
  probation_end_date: string | null;
  probation_status: ProbationStatus | null;
  probation_contract_status: SignedStatus | null;
  contract_signed_date: string | null;
  contract_number: string | null;
  contract_renewal_date: string | null;
  last_salary_raise_date: string | null;
  /** VND */
  current_salary: number | null;
  social_insurance_status: SocialInsuranceStatus | null;
  social_insurance_start_date: string | null;
  hs_national_id: RecordStatus | null;
  hs_resume: RecordStatus | null;
  hs_health_certificate: RecordStatus | null;
  hs_degree: RecordStatus | null;
  hs_birth_certificate: RecordStatus | null;
  hs_residence: RecordStatus | null;
  hs_job_application: RecordStatus | null;
  hs_extra: ExtraRecord[] | null;
  /** Ghi chú nội bộ - null nếu người xem không có quyền xem chi tiết (kể cả chính nhân viên) */
  notes: string | null;
  records_note: string | null;
  /** Link hồ sơ: thư mục hồ sơ gốc trên Drive của HR */
  records_url: string | null;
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
  probation: number;
  /** Trong số đang thử việc: đã qua ngày hết thử việc mà chưa có kết quả */
  probation_overdue: number;
  joined_this_month: number;
  left_this_month: number;
}

/** "employed" = đang làm việc + đang thử việc (thẻ Tổng nhân sự) */
export type EmployeeStatusFilter = EmployeeStatus | "employed";

/** Lọc nhanh theo thẻ thống kê */
export type EmployeePeriod = "joined_month" | "left_month";

/** Các trường nhạy cảm (CCCD, ngân hàng...) là null nếu người xem không có quyền xem chi tiết */
export interface Employee extends EmployeeProfileFields {
  id: number;
  employee_code: string;
  full_name: string;
  /** Tài khoản đăng nhập = mã NV; null = chưa có tài khoản */
  username: string | null;
  phone: string | null;
  national_id: string | null;
  gender: Gender | null;
  date_of_birth: string | null;
  department_id: number | null;
  position_id: number | null;
  /** Zei Level */
  level: PositionLevel | null;
  start_date: string | null;
  status: EmployeeStatus;
  probation_overdue: boolean;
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

export interface EmployeePage {
  items: Employee[];
  total: number;
  page: number;
  page_size: number;
}

export interface EmployeeFormValues {
  records_url: string;
  email: string;
  full_name: string;
  national_id: string;
  gender: Gender | "";
  date_of_birth: string;
  phone: string;
  department_id: string;
  position_id: string;
  level: PositionLevel | "";
  start_date: string;
  permanent_address: string;
  id_issue_date: string;
  id_issue_place: string;
  bank_account_number: string;
  bank_name: string;
  major: string;
  facebook_url: string;
  probation_days: string;
  probation_end_date: string;
  probation_status: ProbationStatus | "";
  probation_contract_status: SignedStatus | "";
  contract_signed_date: string;
  contract_number: string;
  contract_renewal_date: string;
  last_salary_raise_date: string;
  /** Chỉ gồm chữ số (VND) */
  current_salary: string;
  social_insurance_status: SocialInsuranceStatus | "";
  social_insurance_start_date: string;
  hs_national_id: RecordStatus | "";
  hs_resume: RecordStatus | "";
  hs_health_certificate: RecordStatus | "";
  hs_degree: RecordStatus | "";
  hs_birth_certificate: RecordStatus | "";
  hs_residence: RecordStatus | "";
  hs_job_application: RecordStatus | "";
  hs_extra: ExtraRecord[];
  notes: string;
  records_note: string;
  termination_date: string;
  termination_reason: string;
  /** Trạng thái NS: chỉ chọn còn làm / nghỉ việc */
  status: "active" | "terminated";
}

export type SortBy =
  | "full_name"
  | "employee_code"
  | "position"
  | "level"
  | "phone"
  | "department"
  | "status"
  | "document_count"
  | "start_date";

/** Các cột của bảng Hồ sơ nhân sự sắp xếp được, theo thứ tự hiển thị */
export const SORT_LABELS: Partial<Record<SortBy, string>> = {
  full_name: "Họ và tên",
  employee_code: "Mã NV",
  position: "Chức danh",
  level: "Zei Level",
  phone: "Số điện thoại",
  department: "Phòng ban / Team",
  status: "Trạng thái NS",
  document_count: "Tài liệu",
};
export type SortDir = "asc" | "desc";

/** Ngày hết thử việc = ngày nhận việc + số ngày thử việc; "" khi thiếu 1 trong 2 (khi đó nhập tay được). */
export function computeProbationEnd(startDate: string, days: string): string {
  if (!startDate || days === "") return "";
  const end = new Date(`${startDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + Number(days));
  return Number.isNaN(end.getTime()) ? "" : end.toISOString().slice(0, 10);
}

/** Đang thử việc hay không - PHẢI khớp Employee.on_probation ở backend (app/models/personnel.py). Dùng để hiện trước
 *  kết quả ngay trên form; danh sách và thống kê lấy từ backend. */
export function isOnProbation(form: EmployeeFormValues): boolean {
  if (form.status === "terminated") return false;
  if (form.probation_status) return form.probation_status === "in_progress";
  if (form.contract_signed_date) return false;
  if (form.probation_days !== "") return Number(form.probation_days) > 0;
  return !!form.probation_end_date || form.probation_contract_status === "signed";
}

/** 1 người đã được backend chuẩn hóa từ file, gửi lại nguyên vẹn để ghi */
export type EmployeeImportRow = Record<string, unknown> & {
  full_name: string;
  records_url: string | null;
};

export interface EmployeeAttachmentLink {
  doc_type: DocumentType;
  label: string;
  drive_id: string;
}

export interface EmployeeImportResult {
  /** false = đã có người trùng, không ghi gì */
  created: boolean;
  employee_id: number | null;
  employee_code: string | null;
  message: string | null;
}

export interface EmployeeImportFiles {
  attached: number;
  existing: number;
  /** Lỗi thử lại được */
  failed: string[];
  /** Không hỗ trợ, thử lại cũng vậy */
  skipped: string[];
}

/** Ghép trường nhân sự với vị trí cột trong file, null = không lấy từ file */
export type EmployeeImportMapping = Record<string, number | null>;

export interface EmployeeImportColumn {
  index: number;
  /** A, B, ... như trong Excel */
  letter: string;
  /** "" = cột không có tên */
  title: string;
  samples: string[];
}

export interface EmployeeImportColumns {
  sheets: string[];
  sheet: string;
  fields: { field: string; label: string; required: boolean }[];
  columns: EmployeeImportColumn[];
  /** Cách ghép tự động theo tên cột chuẩn */
  mapping: EmployeeImportMapping;
}

export interface EmployeeImportPreviewRow {
  row_number: number;
  status: "new" | "exists" | "error";
  message: string | null;
  warnings: string[];
  full_name: string;
  phone: string | null;
  national_id: string | null;
  department: string | null;
  position: string | null;
  level: PositionLevel | null;
  data: EmployeeImportRow | null;
  /** Link Google Drive của file đính kèm */
  links: EmployeeAttachmentLink[];
  /** Người đã có (status = exists), null = không rõ là ai */
  employee_id: number | null;
}

export interface EmployeeImportPreview {
  rows: EmployeeImportPreviewRow[];
  /** Lý do lỗi gom lại, kèm số dòng trong file */
  problems: { message: string; row_numbers: number[] }[];
  /** Chức danh chưa có trong hệ thống, sẽ được tạo khi nhập */
  new_positions: string[];
}
