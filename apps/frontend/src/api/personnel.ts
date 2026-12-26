import { apiClient } from "@/api/client";
import { blobErrorDetail, PreviewError, saveBlob } from "@/api/documents";
import type { ApprovalLevel, Role } from "@/types/auth";
import type {
  Department,
  DocumentType,
  Employee,
  EmployeeCreateResult,
  EmployeePeriod,
  EmployeeProfileFields,
  EmployeeStats,
  PersonnelPermissions,
  EmployeePage,
  EmployeeAttachmentLink,
  EmployeeImportColumns,
  EmployeeImportFiles,
  EmployeeImportMapping,
  EmployeeImportPreview,
  EmployeeImportResult,
  EmployeeImportRow,
  EmployeeStatus,
  EmployeeStatusFilter,
  Position,
  PositionLevel,
  SortBy,
  SortDir,
} from "@/types/personnel";

export interface ListEmployeesParams {
  search?: string;
  page: number;
  page_size: number;
  sort_by: SortBy;
  sort_dir: SortDir;
  department_id?: number;
  /** Chỉ nhân viên chưa có phòng ban */
  without_department?: boolean;
  position_id?: number;
  /** Chỉ nhân viên chưa có chức danh */
  without_position?: boolean;
  level?: PositionLevel;
  status?: EmployeeStatusFilter;
  period?: EmployeePeriod;
}

export async function listEmployees(params: ListEmployeesParams): Promise<EmployeePage> {
  const { data } = await apiClient.get<EmployeePage>("/personnel/employees", { params });
  return data;
}

export async function getPersonnelPermissions(): Promise<PersonnelPermissions> {
  const { data } = await apiClient.get<PersonnelPermissions>("/personnel/permissions");
  return data;
}

export async function getEmployeeStats(): Promise<EmployeeStats> {
  const { data } = await apiClient.get<EmployeeStats>("/personnel/employees/stats");
  return data;
}

/** Tải file Excel theo đúng bộ lọc + sắp xếp đang xem (không phân trang) */
export async function exportEmployees(params: Omit<ListEmployeesParams, "page" | "page_size">): Promise<void> {
  const { data, headers } = await apiClient.get<Blob>("/personnel/employees/export", { params, responseType: "blob" });
  const match = /filename\*=UTF-8''([^;]+)/.exec(String(headers["content-disposition"] ?? ""));
  saveBlob(data, match ? decodeURIComponent(match[1]) : "nhan-su.xlsx");
}

export async function setEmployeeAccountActive(id: number, isActive: boolean): Promise<Employee> {
  const { data } = await apiClient.put<Employee>(`/personnel/employees/${id}/account/active`, { is_active: isActive });
  return data;
}

/** Đặt về mật khẩu mặc định + bắt đổi ở lần đăng nhập tới; trả về mật khẩu mặc định để hiển thị */
export async function resetEmployeePassword(id: number): Promise<string> {
  const { data } = await apiClient.post<{ password: string }>(`/personnel/employees/${id}/password/reset-default`);
  return data.password;
}

/** Ảnh đại diện (admin đổi cho nhân viên). Backend tự nén nhỏ. */
export async function uploadEmployeeAvatar(id: number, file: File): Promise<Employee> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.put<Employee>(`/personnel/employees/${id}/avatar`, form);
  return data;
}

export async function deleteEmployeeAvatar(id: number): Promise<Employee> {
  const { data } = await apiClient.delete<Employee>(`/personnel/employees/${id}/avatar`);
  return data;
}

/** Nhân viên tự đổi / xóa ảnh đại diện của mình (trang cá nhân) */
export async function uploadMyAvatar(file: File): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  await apiClient.put("/auth/me/avatar", form);
}

export async function deleteMyAvatar(): Promise<void> {
  await apiClient.delete("/auth/me/avatar");
}

/** Ảnh đại diện dạng blob (API cần đăng nhập nên không dùng thẳng <img src>). Trình duyệt cache 1 ngày theo
 *  địa chỉ -> phải gửi kèm version, nếu không đổi ảnh xong vẫn thấy ảnh cũ. */
export async function fetchEmployeeAvatar(id: number | "me", version: string): Promise<Blob> {
  const url = id === "me" ? "/auth/me/avatar" : `/personnel/employees/${id}/avatar`;
  const { data } = await apiClient.get<Blob>(url, { responseType: "blob", params: { v: version } });
  return data;
}

export async function fetchEmployeeDocumentPreview(employeeId: number, documentId: number): Promise<Blob> {
  try {
    const { data } = await apiClient.get<Blob>(`/personnel/employees/${employeeId}/documents/${documentId}/preview`, {
      responseType: "blob",
    });
    return data;
  } catch (error) {
    throw new PreviewError((await blobErrorDetail(error)) ?? "Không tải được bản xem trước. Vui lòng thử lại.", {
      cause: error,
    });
  }
}

export async function downloadEmployeeDocument(employeeId: number, documentId: number, fileName: string): Promise<void> {
  const { data } = await apiClient.get<Blob>(`/personnel/employees/${employeeId}/documents/${documentId}/download`, {
    responseType: "blob",
  });
  saveBlob(data, fileName);
}

export interface CreateEmployeePayload extends Partial<EmployeeProfileFields> {
  full_name: string;
  national_id?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  phone?: string | null;
  department_id?: number | null;
  position_id?: number | null;
  level?: PositionLevel | null;
  start_date?: string | null;
  status?: EmployeeStatus;
  /** Chỉ được lưu khi status = terminated */
  termination_date?: string | null;
  termination_reason?: string | null;
}

export async function createEmployee(payload: CreateEmployeePayload & { role: Role }): Promise<EmployeeCreateResult> {
  const { data } = await apiClient.post<EmployeeCreateResult>("/personnel/employees", payload);
  return data;
}

export async function createEmployeeAccount(
  employeeId: number,
  role: Role,
): Promise<EmployeeCreateResult> {
  const { data } = await apiClient.post<EmployeeCreateResult>(
    `/personnel/employees/${employeeId}/account`,
    { role },
  );
  return data;
}

/** Mã nhân viên dự kiến theo họ tên - chỉ xem trước, mã thật chốt lúc createEmployee. */
export async function previewEmployeeCode(fullName: string): Promise<string> {
  const { data } = await apiClient.get<{ employee_code: string }>(
    "/personnel/employees/code-preview",
    { params: { full_name: fullName } },
  );
  return data.employee_code;
}

/** System Admin đặt mật khẩu mới cho tài khoản nhân viên, không cần mật khẩu cũ */
export async function setEmployeePassword(
  id: number,
  newPassword: string,
  confirmPassword: string,
  requireChange: boolean,
): Promise<void> {
  await apiClient.put(`/personnel/employees/${id}/password`, {
    new_password: newPassword,
    confirm_password: confirmPassword,
    require_change: requireChange,
  });
}

export async function getEmployee(id: number): Promise<Employee> {
  const { data } = await apiClient.get<Employee>(`/personnel/employees/${id}`);
  return data;
}

/** Chỉ gửi trường cần đổi - backend giữ nguyên các trường không gửi (null = xóa giá trị) */
export type UpdateEmployeePayload = Partial<CreateEmployeePayload>;

export async function updateEmployee(
  id: number,
  payload: UpdateEmployeePayload,
): Promise<Employee> {
  const { data } = await apiClient.put<Employee>(`/personnel/employees/${id}`, payload);
  return data;
}

export async function uploadEmployeeDocument(
  employeeId: number,
  file: File,
  docType: DocumentType,
): Promise<Employee> {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await apiClient.post<Employee>(
    `/personnel/employees/${employeeId}/documents`,
    formData,
    { headers: { "Content-Type": "multipart/form-data" }, params: { doc_type: docType } },
  );
  return data;
}

export async function deleteEmployeeDocument(
  employeeId: number,
  documentId: number,
): Promise<Employee> {
  const { data } = await apiClient.delete<Employee>(
    `/personnel/employees/${employeeId}/documents/${documentId}`,
  );
  return data;
}

export async function listDepartments(): Promise<Department[]> {
  const { data } = await apiClient.get<Department[]>("/personnel/departments");
  return data;
}

export interface DepartmentPayload {
  name: string;
  code: string;
}

export async function createDepartment(payload: DepartmentPayload): Promise<Department> {
  const { data } = await apiClient.post<Department>("/personnel/departments", payload);
  return data;
}

export async function updateDepartment(id: number, payload: DepartmentPayload): Promise<Department> {
  const { data } = await apiClient.put<Department>(`/personnel/departments/${id}`, payload);
  return data;
}

export async function deleteDepartment(id: number): Promise<void> {
  await apiClient.delete(`/personnel/departments/${id}`);
}

export async function listPositions(): Promise<Position[]> {
  const { data } = await apiClient.get<Position[]>("/personnel/positions");
  return data;
}

export interface PositionPayload {
  title: string;
  approval_level: ApprovalLevel;
}

export async function createPosition(payload: PositionPayload): Promise<Position> {
  const { data } = await apiClient.post<Position>("/personnel/positions", payload);
  return data;
}

export async function updatePosition(id: number, payload: PositionPayload): Promise<Position> {
  const { data } = await apiClient.put<Position>(`/personnel/positions/${id}`, payload);
  return data;
}

export async function deletePosition(id: number): Promise<void> {
  await apiClient.delete(`/personnel/positions/${id}`);
}

/** Đọc các cột trong file Excel + cách ghép tự động với trường nhân sự */
export async function readEmployeeImportColumns(file: File, sheet?: string): Promise<EmployeeImportColumns> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post<EmployeeImportColumns>("/personnel/employees/import/columns", form, {
    params: { sheet },
  });
  return data;
}

/** Đọc + kiểm tra từng dòng theo cách ghép cột đã chọn, chưa ghi gì */
export async function previewEmployeeImport(
  file: File,
  sheet: string,
  mapping: EmployeeImportMapping,
): Promise<EmployeeImportPreview> {
  const form = new FormData();
  form.append("file", file);
  form.append("mapping", JSON.stringify(mapping));
  const { data } = await apiClient.post<EmployeeImportPreview>("/personnel/employees/import/preview", form, {
    params: { sheet },
  });
  return data;
}

/** Thêm đúng 1 người; đã có người trùng -> created = false */
export async function importEmployeeRow(row: EmployeeImportRow): Promise<EmployeeImportResult> {
  const { data } = await apiClient.post<EmployeeImportResult>("/personnel/employees/import/row", row, { timeout: 60_000 });
  return data;
}

/** Sao chép file từ link Drive vào hồ sơ + điền Link hồ sơ nếu đang trống. Gọi lại được. */
export async function importEmployeeFiles(
  employeeId: number,
  payload: { links: EmployeeAttachmentLink[]; records_url: string | null },
): Promise<EmployeeImportFiles> {
  const { data } = await apiClient.post<EmployeeImportFiles>(`/personnel/employees/${employeeId}/import-files`, payload, {
    timeout: 300_000,
  });
  return data;
}
