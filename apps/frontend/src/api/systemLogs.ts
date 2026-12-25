import { apiClient } from "@/api/client";

export type LogLevel = "error" | "warning";
export type LogSource = "api" | "import" | "client" | "system";

export interface SystemLog {
  id: number;
  /** Mã lỗi người dùng nhìn thấy khi hệ thống hỏng */
  code: string;
  created_at: string;
  last_seen_at: string;
  /** Lỗi giống hệt lặp lại trong thời gian ngắn được gộp thành 1 dòng */
  occurrences: number;
  level: LogLevel;
  source: LogSource;
  feature: string;
  message: string;
  method: string | null;
  path: string | null;
  page: string | null;
  status_code: number | null;
  location: string | null;
  username: string | null;
  user_name: string | null;
}

export interface SystemLogDetails {
  /** Dữ liệu gửi lên sai (422) */
  fields?: { field: string; error: string; type: string }[];
  /** Nhập nhân sự từ Excel */
  file?: string;
  sheet?: string | null;
  total_rows?: number;
  error_rows?: number;
  problems?: { message: string; row_numbers: number[] }[];
  /** File đính kèm chưa lấy được */
  failed?: string[];
  skipped?: string[];
}

export interface SystemLogDetail extends SystemLog {
  hint: string | null;
  error_type: string | null;
  traceback: string | null;
  details: SystemLogDetails | null;
  ip: string | null;
  user_agent: string | null;
}

export interface SystemLogPage {
  items: SystemLog[];
  total: number;
  error_count: number;
  warning_count: number;
  features: string[];
  retention_months: number;
}

export interface SystemLogFilters {
  search: string;
  level: LogLevel | "";
  source: LogSource | "";
  feature: string;
  date_from: string;
  date_to: string;
  page: number;
  page_size: number;
}

export async function listSystemLogs(filters: SystemLogFilters): Promise<SystemLogPage> {
  const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ""));
  const { data } = await apiClient.get<SystemLogPage>("/system-logs", { params });
  return data;
}

export async function getSystemLog(id: number): Promise<SystemLogDetail> {
  const { data } = await apiClient.get<SystemLogDetail>(`/system-logs/${id}`);
  return data;
}

export interface ClientErrorReport {
  message: string;
  error_type?: string;
  stack?: string;
  component_stack?: string;
}

export async function reportClientError(report: ClientErrorReport): Promise<void> {
  await apiClient.post("/system-logs/client", report);
}
