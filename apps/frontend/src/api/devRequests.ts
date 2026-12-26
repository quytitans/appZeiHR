import { apiClient } from "@/api/client";
import type {
  DevRequest,
  DevRequestInput,
  DevRequestKind,
  DevRequestPage,
  DevRequestPriority,
  DevRequestSortField,
  DevRequestStatus,
  DevRequestStatusFilter,
} from "@/types/devRequests";

export interface ListDevRequestsParams {
  search?: string;
  status?: DevRequestStatusFilter;
  kind?: DevRequestKind;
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

function toForm({ images, keep_image_ids = [], ...fields }: DevRequestInput): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) form.append(key, value);
  for (const id of keep_image_ids) form.append("keep_image_ids", String(id));
  for (const image of images) form.append("images", image);
  return form;
}

/** Ảnh đính kèm, tải qua API có kiểm tra quyền */
export async function fetchDevRequestImage(requestId: number, imageId: number): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`/dev-requests/${requestId}/images/${imageId}`, { responseType: "blob" });
  return data;
}

export async function createDevRequest(payload: DevRequestInput): Promise<DevRequest> {
  const { data } = await apiClient.post<DevRequest>("/dev-requests", toForm(payload));
  return data;
}

export async function updateDevRequest(id: number, payload: DevRequestInput): Promise<DevRequest> {
  const { data } = await apiClient.put<DevRequest>(`/dev-requests/${id}`, toForm(payload));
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
