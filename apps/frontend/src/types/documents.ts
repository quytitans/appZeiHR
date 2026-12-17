export type DocumentStatus = "new" | "approved";

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  new: "Mới",
  approved: "Đã duyệt",
};

export interface DocumentCategory {
  id: number;
  name: string;
  code: string;
}

/** Nhóm nghiệp vụ (Chung, Đào tạo, Kế toán...) - màn đầu tiên khi vào Tài liệu văn bản ban hành */
export interface DocumentGroup {
  id: number;
  name: string;
  code: string;
  description: string | null;
  document_count: number;
  /** Đang giới hạn người xem (có chọn chức danh/tài khoản) */
  is_restricted: boolean;
  /** Bị chặn hoàn toàn - ưu tiên cao hơn is_restricted */
  is_blocked: boolean;
}

export interface IssuedDocument {
  id: number;
  title: string;
  description: string | null;
  category: DocumentCategory;
  group_id: number | null;
  file_name: string;
  file_url: string;
  status: DocumentStatus;
  created_at: string;
  updated_at: string;
}

export type DocumentSortBy = "title" | "description" | "file_name" | "status" | "updated_at";
export type SortDir = "asc" | "desc";

export interface IssuedDocumentPage {
  items: IssuedDocument[];
  total: number;
  page: number;
  page_size: number;
}
