export type DocumentStatus = "new" | "approved";

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  new: "Mới",
  approved: "Đã duyệt",
};

/** Danh mục riêng của 1 nhóm nghiệp vụ */
export interface DocumentCategory {
  id: number;
  name: string;
  /** Danh mục "Khác": không sửa/xóa được, nhận tài liệu của danh mục bị xóa */
  is_default: boolean;
}

export interface DocumentCategoryWithCount extends DocumentCategory {
  /** Số tài liệu đang hiển thị (không tính tài liệu trong Lưu trữ) */
  document_count: number;
}

/** Nhóm nghiệp vụ (Chung, Đào tạo, Kế toán...) - màn đầu tiên khi vào Tài liệu văn bản ban hành */
export type DocumentGroupColor =
  | "brand"
  | "blue"
  | "sky"
  | "cyan"
  | "teal"
  | "emerald"
  | "green"
  | "indigo"
  | "violet"
  | "slate";

export interface DocumentGroup {
  id: number;
  name: string;
  code: string;
  description: string | null;
  color: DocumentGroupColor;
  document_count: number;
  /** Đang giới hạn người xem (có chọn chức danh/tài khoản) */
  is_restricted: boolean;
  /** Bị chặn hoàn toàn - ưu tiên cao hơn is_restricted */
  is_blocked: boolean;
}

/** 1 mục trong Lưu trữ: cả nhóm nghiệp vụ (thư mục) hoặc 1 tài liệu bị xóa riêng lẻ */
export interface ArchiveItem {
  kind: "group" | "document";
  id: number;
  name: string;
  description: string | null;
  /** Chỉ có với kind="group" */
  document_count: number | null;
  /** 2 trường dưới chỉ có với kind="document" */
  file_name: string | null;
  file_size: number | null;
  origin_group_name: string | null;
  /** Nhóm chứa ban đầu cũng đang nằm trong Lưu trữ */
  origin_group_deleted: boolean;
  deleted_at: string;
  deleted_by: string | null;
}

export interface DocumentGroupInput {
  name: string;
  description: string | null;
  color: DocumentGroupColor;
}

export interface IssuedDocument {
  id: number;
  title: string;
  description: string | null;
  category: DocumentCategory;
  group_id: number | null;
  file_name: string;
  /** Dung lượng (byte); null với tài liệu cũ chưa cập nhật */
  file_size: number | null;
  status: DocumentStatus;
  created_at: string;
  updated_at: string;
  /** Người đang xem đã ghim tài liệu này */
  is_favorite: boolean;
  /** Có danh sách người xem riêng (hẹp hơn nhóm) */
  is_restricted: boolean;
  /** Khóa tạm thời: hiện tên nhưng không mở được (trừ admin và người upload) */
  is_locked: boolean;
  locked_at: string | null;
  lock_reason: string | null;
  locked_by_name: string | null;
  uploaded_by_name: string | null;
  /** Người đang xem đổi được phân quyền xem / khóa (System Admin hoặc người upload) */
  can_manage: boolean;
  /** Người đang xem mở (xem trước / tải / chia sẻ) được */
  can_open: boolean;
}

/** 1 tài liệu mở từ link chia sẻ nội bộ */
export interface IssuedDocumentDetail extends IssuedDocument {
  group_name: string | null;
}

/** 1 dòng ở mục Đã ghim / Xem gần đây */
export interface DocumentShortcut {
  id: number;
  title: string;
  file_name: string;
  file_size: number | null;
  group_id: number | null;
  group_name: string | null;
  is_favorite: boolean;
  is_locked: boolean;
  lock_reason: string | null;
  can_open: boolean;
  /** Lúc ghim hoặc lần xem gần nhất */
  at: string;
}

export interface DocumentShortcuts {
  favorites: DocumentShortcut[];
  recent: DocumentShortcut[];
}

export interface ArchiveInfo {
  item_count: number;
  is_restricted: boolean;
  is_blocked: boolean;
}

/** Lỗi 409 khi khôi phục: tên nhóm đã bị nhóm khác dùng */
export interface GroupNameConflict {
  code: "group_name_conflict";
  group_id: number;
  group_name: string;
}

export type DocumentSortBy = "title" | "description" | "category" | "file_name" | "status" | "updated_at";
export type SortDir = "asc" | "desc";
export type DocumentState = "restricted" | "locked";

export interface IssuedDocumentPage {
  items: IssuedDocument[];
  total: number;
  page: number;
  page_size: number;
}
