import axios from "axios";

import type { AccessRule } from "@/api/access";
import { apiClient } from "@/api/client";
import type {
  ArchiveInfo,
  ArchiveItem,
  DocumentCategory,
  DocumentCategoryWithCount,
  DocumentGroup,
  DocumentGroupInput,
  DocumentSortBy,
  GroupNameConflict,
  IssuedDocument,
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
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Đợi trình duyệt bắt đầu lưu file rồi mới giải phóng bộ nhớ
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Chuyển 1 tài liệu vào Lưu trữ */
export async function deleteDocument(documentId: number): Promise<void> {
  await apiClient.delete(`/documents/${documentId}`);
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
