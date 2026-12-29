import { apiClient, VIEW_AS_HEADER } from "@/api/client";
import type { PositionLevel } from "@/types/personnel";

/**
 * Phân quyền xem 1 đối tượng. Cả 4 danh sách rỗng = tất cả được xem (xem CLAUDE.md).
 * is_blocked=true ghi đè các danh sách: không ai xem được trừ ACCESS_ADMIN_ROLES.
 */
export interface AccessRule {
  position_ids: number[];
  user_ids: number[];
  department_ids: number[];
  /** Zei Level của chức danh đang giữ */
  levels: PositionLevel[];
  is_blocked: boolean;
}

/** Phần "chọn ai" của 1 quy tắc, không gồm Chặn tất cả */
export type AccessTargets = Omit<AccessRule, "is_blocked">;

/** Có chọn ai không (rỗng = mặc định của danh sách trống) */
export const hasTargets = (rule: AccessTargets) =>
  rule.position_ids.length + rule.user_ids.length + rule.department_ids.length + rule.levels.length > 0;

export interface AccessOptions {
  departments: { id: number; name: string }[];
  positions: { id: number; title: string; level: PositionLevel }[];
  accounts: {
    id: number;
    username: string;
    full_name: string | null;
    position_title: string | null;
    position_id: number | null;
    position_level: PositionLevel | null;
    department_id: number | null;
  }[];
}

export interface VisibleModule {
  key: string;
  is_restricted: boolean;
  is_blocked: boolean;
  /** Chức năng mà phân quyền = quyền quản lý (Đào tạo nội bộ): tài khoản hiện tại có quản lý được không */
  can_manage: boolean;
}

/** Vai trò được cấu hình phân quyền - khớp ACCESS_ADMIN_ROLES ở backend (app/common/access.py) */
export const ACCESS_ADMIN_ROLES = ["system_admin"];

export async function getAccessOptions(): Promise<AccessOptions> {
  const { data } = await apiClient.get<AccessOptions>("/access/options");
  return data;
}

/** Danh sách cho popup View By: luôn hỏi bằng quyền thật của admin, kể cả khi đang xem với tư cách người khác */
export async function getViewAsOptions(): Promise<AccessOptions> {
  const { data } = await apiClient.get<AccessOptions>("/access/options", { headers: { [VIEW_AS_HEADER]: "" } });
  return data;
}

export async function listVisibleModules(): Promise<VisibleModule[]> {
  const { data } = await apiClient.get<VisibleModule[]>("/access/modules");
  return data;
}

export async function getModuleAccess(moduleKey: string): Promise<AccessRule> {
  const { data } = await apiClient.get<AccessRule>(`/access/modules/${moduleKey}`);
  return data;
}

export async function updateModuleAccess(moduleKey: string, payload: AccessRule): Promise<AccessRule> {
  const { data } = await apiClient.put<AccessRule>(`/access/modules/${moduleKey}`, payload);
  return data;
}

/** Hiện trạng 1 đối tượng ở trang Quản lý phân quyền (đọc thẳng DB) */
export interface OverviewRule extends AccessRule {
  /** Đang đúng giá trị mặc định (giống nút "Reset về mặc định") */
  is_default: boolean;
}

export interface AccessOverview {
  modules: { key: string; rule: OverviewRule }[];
  groups: { id: number; name: string; document_count: number; rule: OverviewRule }[];
  documents: {
    id: number;
    title: string;
    group_id: number | null;
    group_name: string | null;
    position_ids: number[];
    user_ids: number[];
    department_ids: number[];
    levels: PositionLevel[];
    is_locked: boolean;
    lock_reason: string | null;
    locked_by_name: string | null;
    uploaded_by_name: string | null;
  }[];
  departments: { id: number; name: string }[];
  positions: { id: number; title: string }[];
  accounts: { id: number; label: string; username: string; is_active: boolean }[];
}

/** Query key dùng chung: mọi chỗ sửa phân quyền đều làm mới key này (xem AccessControlModal) */
export const ACCESS_OVERVIEW_KEY = ["access-overview"];

export async function getAccessOverview(): Promise<AccessOverview> {
  const { data } = await apiClient.get<AccessOverview>("/access/overview");
  return data;
}

/** Giá trị "Reset về mặc định" của 1 chức năng / quyền phụ (backend quyết định, vd upload: CEO) */
export async function getModuleAccessDefault(moduleKey: string): Promise<AccessRule> {
  const { data } = await apiClient.get<AccessRule>(`/access/modules/${moduleKey}/default`);
  return data;
}
