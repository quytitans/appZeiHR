import { apiClient } from "@/api/client";
import type {
  DevRequest,
  DevRequestInput,
  DevRequestPage,
  DevRequestPriority,
  DevRequestSortField,
  DevRequestStatus,
  DevRequestStatusFilter,
} from "@/types/devRequests";

export interface ListDevRequestsParams {
  search?: string;
  status?: DevRequestStatusFilter;
  priority?: DevRequestPriority;
  /** ISO yyyy-mm-dd, gồm cả 2 đầu */
  date_from?: string;
  date_to?: string;
  sort_by?: DevRequestSortField;
  order?: "asc" | "desc";
  page: number;
  page_size: number;
}

/** Admin: đề xuất của mọi người; người khác: đề xuất của chính mình */
export async function listDevRequests(params: ListDevRequestsParams): Promise<DevRequestPage> {
  const { data } = await apiClient.get<DevRequestPage>("/dev-requests", { params });
  return data;
}

/** Chỉ System Admin và người gửi xem được; người khác nhận 404 */
export async function getDevRequest(id: number): Promise<DevRequest> {
  const { data } = await apiClient.get<DevRequest>(`/dev-requests/${id}`);
  return data;
}

export async function createDevRequest(payload: DevRequestInput): Promise<DevRequest> {
  const { data } = await apiClient.post<DevRequest>("/dev-requests", payload);
  return data;
}

export async function updateDevRequest(id: number, payload: DevRequestInput): Promise<DevRequest> {
  const { data } = await apiClient.put<DevRequest>(`/dev-requests/${id}`, payload);
  return data;
}

/** status = "rejected" bắt buộc kèm rejectReason */
export async function updateDevRequestStatus(
  id: number,
  status: DevRequestStatus,
  rejectReason?: string,
): Promise<DevRequest> {
  const { data } = await apiClient.put<DevRequest>(`/dev-requests/${id}/status`, {
    status,
    reject_reason: rejectReason,
  });
  return data;
}

export async function deleteDevRequest(id: number): Promise<void> {
  await apiClient.delete(`/dev-requests/${id}`);
}
