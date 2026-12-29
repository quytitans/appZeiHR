import { apiClient, VIEW_AS_HEADER } from "@/api/client";
import type { ApprovalLevel, AuthUser, Role } from "@/types/auth";
import type { Employee } from "@/types/personnel";

export async function login(username: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const form = new URLSearchParams();
  form.set("username", username);
  form.set("password", password);

  const { data } = await apiClient.post<{ access_token: string }>("/auth/login", form, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  const { data: user } = await apiClient.get<AuthUser>("/auth/me", {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  return { token: data.access_token, user };
}

export interface MyProfile {
  username: string;
  role: Role;
  /** Admin chính: được quản lý các admin khác */
  is_primary_admin: boolean;
  /** null với tài khoản hệ thống không gắn hồ sơ nhân viên */
  employee: Employee | null;
  manager: { id: number; employee_code: string; full_name: string } | null;
  approval_level: ApprovalLevel | null;
}

/** Hồ sơ của chính người đăng nhập - không cần quyền chức năng Hồ sơ nhân sự */
export async function getMyProfile(): Promise<MyProfile> {
  const { data } = await apiClient.get<MyProfile>("/auth/me/profile");
  return data;
}

/** Tự đổi mật khẩu (cả lần bắt buộc đổi đầu tiên) */
export async function changePassword(currentPassword: string, newPassword: string, confirmPassword: string): Promise<void> {
  await apiClient.post("/auth/change-password", {
    current_password: currentPassword,
    new_password: newPassword,
    confirm_password: confirmPassword,
  });
}

/** Tài khoản mà admin sắp xem với tư cách (target: xem lib/viewAs.ts) */
export async function getViewAsUser(target: string): Promise<AuthUser> {
  const { data } = await apiClient.get<AuthUser>("/auth/me", { headers: { [VIEW_AS_HEADER]: target } });
  return data;
}

export async function getMe(): Promise<AuthUser> {
  const { data } = await apiClient.get<AuthUser>("/auth/me");
  return data;
}
