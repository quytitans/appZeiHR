import axios from "axios";

import type { PositionLevel } from "@/types/personnel";
import type { AccessOptions, AccessRule } from "@/api/access";
import { apiClient } from "@/api/client";
import type {
  ArchiveInfo,
  ArchiveItem,
  DocumentCategory,
  DocumentCategoryWithCount,
  DocumentGroup,
  DocumentGroupInput,
  DocumentSortBy,
  DocumentState,
  GroupNameConflict,
  DocumentShortcuts,
  IssuedDocument,
  IssuedDocumentDetail,
  IssuedDocumentPage,
  SortDir,
} from "@/types/documents";

export interface ListDocumentsParams {
  group_id?: number;
  search?: string;
  category_id?: number;
  page: number;
  page_size: number;
  sort_by: DocumentSortBy;
  sort_dir: SortDir;
  /** restricted: đang giới hạn người xem; locked: đang khóa */
  state?: DocumentState;
}

export async function listDocuments(params: ListDocumentsParams): Promise<IssuedDocumentPage> {
  const { data } = await apiClient.get<IssuedDocumentPage>("/documents", { params });
  return data;
}

/** Danh mục của 1 nhóm, "Khác" luôn đứng cuối */
export async function listGroupCategories(groupId: number): Promise<DocumentCategoryWithCount[]> {
  const { data } = await apiClient.get<DocumentCategoryWithCount[]>(`/documents/groups/${groupId}/categories`);
  return data;
}

export async function createGroupCategory(groupId: number, name: string): Promise<DocumentCategory> {
  const { data } = await apiClient.post<DocumentCategory>(`/documents/groups/${groupId}/categories`, { name });
  return data;
}

export async function renameGroupCategory(groupId: number, categoryId: number, name: string): Promise<DocumentCategory> {
  const { data } = await apiClient.put<DocumentCategory>(`/documents/groups/${groupId}/categories/${categoryId}`, {
    name,
  });
  return data;
}

/** Xóa danh mục; tài liệu bên trong (kể cả trong Lưu trữ) chuyển sang danh mục mặc định "Khác" */
export async function deleteGroupCategory(
  groupId: number,
  categoryId: number,
): Promise<{ moved_count: number; default_category_name: string }> {
  const { data } = await apiClient.delete(`/documents/groups/${groupId}/categories/${categoryId}`);
  return data;
}

export interface UpdateDocumentInput {
  title: string;
  description: string;
  category_id: number;
  /** Có = thay file; file cũ bị xóa vĩnh viễn sau khi lưu thành công */
  file?: File;
}

/** Sửa tài liệu; trả về cảnh báo nếu đã thay file nhưng chưa xóa được file cũ */
export async function updateDocument(
  documentId: number,
  { file, ...fields }: UpdateDocumentInput,
): Promise<{ document: IssuedDocument; warning: string | null }> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  if (file) form.append("file", file);
  const { data } = await apiClient.put(`/documents/${documentId}`, form);
  return data;
}

export async function listDocumentGroups(): Promise<DocumentGroup[]> {
  const { data } = await apiClient.get<DocumentGroup[]>("/documents/groups");
  return data;
}

export async function getDocumentGroup(groupId: number): Promise<DocumentGroup> {
  const { data } = await apiClient.get<DocumentGroup>(`/documents/groups/${groupId}`);
  return data;
}

export async function createDocumentGroup(payload: DocumentGroupInput): Promise<DocumentGroup> {
  const { data } = await apiClient.post<DocumentGroup>("/documents/groups", payload);
  return data;
}

export async function updateDocumentGroup(groupId: number, payload: DocumentGroupInput): Promise<DocumentGroup> {
  const { data } = await apiClient.put<DocumentGroup>(`/documents/groups/${groupId}`, payload);
  return data;
}

/** Chuyển cả nhóm (kèm tài liệu bên trong) vào Lưu trữ */
export async function deleteDocumentGroup(groupId: number): Promise<void> {
  await apiClient.delete(`/documents/groups/${groupId}`);
}

/** Giới hạn upload do backend quy định */
export interface UploadConfig {
  can_upload: boolean;
  is_restricted: boolean;
  is_blocked: boolean;
  /** false khi backend chưa được cấu hình Google Drive */
  is_ready: boolean;
  max_files: number;
  concurrency: number;
  max_size_mb: number;
  extensions: string[];
}

export async function getUploadConfig(): Promise<UploadConfig> {
  const { data } = await apiClient.get<UploadConfig>("/documents/upload-config");
  return data;
}

export interface UploadDocumentInput {
  file: File;
  title: string;
  description: string;
  category_id: number;
  group_id: number;
  /** Gửi lại cùng mã thì backend không tạo tài liệu trùng */
  upload_key: string;
}

export async function uploadDocument({ file, ...fields }: UploadDocumentInput): Promise<void> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  form.append("file", file);
  await apiClient.post("/documents", form);
}

export async function downloadDocument(documentId: number, fileName: string): Promise<void> {
  const { data } = await apiClient.get<Blob>(`/documents/${documentId}/download`, { responseType: "blob" });
  saveBlob(data, fileName);
}

/** Lưu blob về máy với tên file cho trước */
export function saveBlob(data: Blob, fileName: string): void {
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Đợi trình duyệt bắt đầu lưu file rồi mới giải phóng bộ nhớ
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Lỗi của request tải file (responseType blob): đọc chữ trong blob ra để lấy câu báo lỗi của backend */
export async function blobErrorDetail(error: unknown): Promise<string | null> {
  if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
    try {
      const detail = JSON.parse(await error.response.data.text()).detail;
      return typeof detail === "string" ? detail : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Lỗi xem trước, message đã viết sẵn cho người dùng */
export class PreviewError extends Error {}

/**
 * Bản xem trước: PDF/ảnh là file gốc; Word/Excel/PowerPoint là PDF do backend chuyển đổi (lần đầu
 * mất vài giây). Trả blob để hiển thị qua object URL - không có link công khai tới file.
 */
export async function fetchDocumentPreview(documentId: number): Promise<Blob> {
  try {
    const { data } = await apiClient.get<Blob>(`/documents/${documentId}/preview`, { responseType: "blob" });
    return data;
  } catch (error) {
    throw new PreviewError((await blobErrorDetail(error)) ?? "Không tải được bản xem trước. Vui lòng thử lại.", {
      cause: error,
    });
  }
}

/** 1 tài liệu đang hiển thị (link chia sẻ nội bộ); 404 khi không có hoặc không có quyền xem */
export async function getDocument(documentId: number): Promise<IssuedDocumentDetail> {
  const { data } = await apiClient.get<IssuedDocumentDetail>(`/documents/${documentId}`);
  return data;
}

export async function setDocumentFavorite(documentId: number, favorite: boolean): Promise<void> {
  if (favorite) await apiClient.put(`/documents/${documentId}/favorite`);
  else await apiClient.delete(`/documents/${documentId}/favorite`);
}

/** Đã ghim + Xem gần đây của người đang đăng nhập */
export async function getDocumentShortcuts(): Promise<DocumentShortcuts> {
  const { data } = await apiClient.get<DocumentShortcuts>("/documents/shortcuts");
  return data;
}

/** Chuyển 1 tài liệu vào Lưu trữ */
export async function deleteDocument(documentId: number): Promise<void> {
  await apiClient.delete(`/documents/${documentId}`);
}

/** Chuyển nhiều tài liệu vào Lưu trữ; backend làm trong 1 giao dịch (lỗi 1 cái thì không xóa cái nào) */
export async function deleteDocuments(documentIds: number[]): Promise<void> {
  await apiClient.post("/documents/bulk-delete", { document_ids: documentIds });
}

/** Khớp ADMIN_DEFAULT_KEYS ở backend (app/common/access.py) */
export const DOCUMENT_UPLOAD_ACCESS_KEY = "documents-upload";
export const DOCUMENT_ARCHIVE_ACCESS_KEY = "documents-archive";

/** null khi người dùng không được xem Lưu trữ */
export async function getDocumentArchiveInfo(): Promise<ArchiveInfo | null> {
  const { data } = await apiClient.get<ArchiveInfo | null>("/documents/archive/info");
  return data;
}

export async function listDocumentArchive(): Promise<ArchiveItem[]> {
  const { data } = await apiClient.get<ArchiveItem[]>("/documents/archive");
  return data;
}

/** Cách xử lý khi tên nhóm đã bị nhóm khác dùng - chọn 1 trong 2, bỏ trống ở lần gọi đầu */
export interface RestoreOptions {
  merge_into_group_id?: number;
  new_group_name?: string;
}

/** Khôi phục 1 mục trong Lưu trữ, trả về tên nhóm chứa nó sau khi khôi phục */
export async function restoreArchiveItem(item: ArchiveItem, options: RestoreOptions = {}): Promise<string | null> {
  const { data } = await apiClient.post<{ group_name: string | null }>(
    `/documents/archive/${item.kind === "group" ? "groups" : "documents"}/${item.id}/restore`,
    options,
  );
  return data.group_name;
}

/** Lấy thông tin trùng tên nhóm từ lỗi của restoreArchiveItem; null nếu là lỗi khác */
export function getGroupNameConflict(error: unknown): GroupNameConflict | null {
  if (!axios.isAxiosError(error)) return null;
  const detail = error.response?.data?.detail;
  return detail?.code === "group_name_conflict" ? detail : null;
}

/** Xóa vĩnh viễn, gồm cả file trên Google Drive; thư mục thì xóa mọi tài liệu bên trong */
export async function purgeArchiveItem(item: ArchiveItem): Promise<void> {
  await apiClient.delete(`/documents/archive/${item.kind === "group" ? "groups" : "documents"}/${item.id}`);
}

export async function listArchivedGroupDocuments(groupId: number): Promise<IssuedDocument[]> {
  const { data } = await apiClient.get<IssuedDocument[]>(`/documents/archive/groups/${groupId}/documents`);
  return data;
}

export async function getDocumentGroupAccess(groupId: number): Promise<AccessRule> {
  const { data } = await apiClient.get<AccessRule>(`/documents/groups/${groupId}/access`);
  return data;
}

/** Ghi đè phân quyền; gửi 2 danh sách rỗng = reset về "tất cả được xem" */
export async function updateDocumentGroupAccess(groupId: number, payload: AccessRule): Promise<AccessRule> {
  const { data } = await apiClient.put<AccessRule>(`/documents/groups/${groupId}/access`, payload);
  return data;
}

// ---------- Phân quyền xem & khóa từng tài liệu (System Admin + người upload) ----------

export interface BulkResult {
  updated: number;
  skipped: number;
}

/** Chức danh + tài khoản cho popup phân quyền tài liệu (mở cho cả người được upload) */
export async function getDocumentAccessOptions(): Promise<AccessOptions> {
  const { data } = await apiClient.get<AccessOptions>("/documents/access-options");
  return data;
}

export async function getDocumentAccess(documentId: number): Promise<AccessRule> {
  const { data } = await apiClient.get<AccessRule>(`/documents/${documentId}/access`);
  return data;
}

export async function updateDocumentAccess(documentId: number, payload: AccessRule): Promise<AccessRule> {
  const { data } = await apiClient.put<AccessRule>(`/documents/${documentId}/access`, { ...payload, is_blocked: false });
  return data;
}

export async function lockDocument(documentId: number, reason: string): Promise<IssuedDocument> {
  const { data } = await apiClient.put<IssuedDocument>(`/documents/${documentId}/lock`, { reason });
  return data;
}

export async function unlockDocument(documentId: number): Promise<IssuedDocument> {
  const { data } = await apiClient.delete<IssuedDocument>(`/documents/${documentId}/lock`);
  return data;
}

export async function bulkUpdateDocumentAccess(payload: {
  document_ids: number[];
  position_ids: number[];
  user_ids: number[];
  department_ids: number[];
  levels: PositionLevel[];
  mode: "replace" | "add";
}): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>("/documents/bulk-access", payload);
  return data;
}

export async function bulkLockDocuments(documentIds: number[], reason: string): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>("/documents/bulk-lock", { document_ids: documentIds, reason });
  return data;
}

export async function bulkUnlockDocuments(documentIds: number[]): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>("/documents/bulk-unlock", { document_ids: documentIds });
  return data;
}

/** Phân quyền mặc định của nhóm nghiệp vụ (khi tạo nhóm và khi bấm "Reset về mặc định") */
export async function getDocumentGroupAccessDefault(): Promise<AccessRule> {
  const { data } = await apiClient.get<AccessRule>("/documents/group-access-default");
  return data;
}
