export type DevRequestPriority = "low" | "medium" | "high";
export type DevRequestKind = "bug" | "improvement" | "feature";
export type DevRequestStatus = "new" | "in_progress" | "done" | "rejected";

export const PRIORITY_LABELS: Record<DevRequestPriority, string> = {
  low: "Thấp",
  medium: "Trung bình",
  high: "Cao",
};

export const DEV_KIND_LABELS: Record<DevRequestKind, string> = {
  bug: "Lỗi",
  improvement: "Đề xuất cải tiến",
  feature: "Tính năng mong muốn có thêm",
};
/** Tên ngắn cho nhãn trên danh sách */
export const DEV_KIND_SHORT_LABELS: Record<DevRequestKind, string> = {
  bug: "Lỗi",
  improvement: "Cải tiến",
  feature: "Tính năng mới",
};

export const DEV_STATUS_LABELS: Record<DevRequestStatus, string> = {
  new: "Mới",
  in_progress: "Đang xử lý",
  done: "Đã xử lý",
  rejected: "Từ chối",
};

export interface DevRequestImage {
  id: number;
  file_name: string;
}

export interface DevRequest {
  id: number;
  /** null = gửi trước khi có phân loại */
  kind: DevRequestKind | null;
  title: string;
  description: string;
  priority: DevRequestPriority;
  status: DevRequestStatus;
  /** Có khi status = rejected */
  reject_reason: string | null;
  /** Bị xóa vĩnh viễn khi đề xuất chuyển sang "Đã xử lý" */
  images: DevRequestImage[];
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  created_by_username: string | null;
  /** Sửa nội dung: chỉ người gửi, khi còn "Mới" (System Admin không sửa) */
  can_edit: boolean;
  /** Cùng quy tắc với sửa: chỉ người gửi, khi còn "Mới" */
  can_delete: boolean;
}

export interface DevRequestCounts {
  all: number;
  /** Mới + Đang xử lý */
  open: number;
  new: number;
  in_progress: number;
  done: number;
  rejected: number;
}

/** Bộ lọc trạng thái trên danh sách: "open" = chưa xong (Mới + Đang xử lý) */
export type DevRequestStatusFilter = DevRequestStatus | "open";

export type DevRequestSortField = "created_at" | "updated_at" | "title" | "sender" | "priority" | "status";

export interface DevRequestPage {
  items: DevRequest[];
  total: number;
  page: number;
  page_size: number;
  counts: DevRequestCounts;
  /** Đang xem danh sách của mọi người (System Admin) */
  is_admin: boolean;
}

export interface DevRequestInput {
  kind: DevRequestKind;
  title: string;
  description: string;
  priority: DevRequestPriority;
  /** Chỉ System Admin đặt được; người khác gửi lên sẽ bị bỏ qua */
  status?: DevRequestStatus;
  /** Bắt buộc khi status = rejected */
  reject_reason?: string;
  /** Ảnh mới đính kèm */
  images: File[];
  /** Khi sửa: ảnh cũ giữ lại, ảnh không có trong danh sách bị xóa hẳn */
  keep_image_ids?: number[];
}
