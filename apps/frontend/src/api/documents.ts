import type { AccessRule } from "@/api/access";
import { apiClient } from "@/api/client";
import type {
  DocumentCategory,
  DocumentGroup,
  DocumentSortBy,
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

export async function listDocumentCategories(): Promise<DocumentCategory[]> {
  const { data } = await apiClient.get<DocumentCategory[]>("/documents/categories");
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

export async function getDocumentGroupAccess(groupId: number): Promise<AccessRule> {
  const { data } = await apiClient.get<AccessRule>(`/documents/groups/${groupId}/access`);
  return data;
}

/** Ghi đè phân quyền; gửi 2 danh sách rỗng = reset về "tất cả được xem" */
export async function updateDocumentGroupAccess(groupId: number, payload: AccessRule): Promise<AccessRule> {
  const { data } = await apiClient.put<AccessRule>(`/documents/groups/${groupId}/access`, payload);
  return data;
}
