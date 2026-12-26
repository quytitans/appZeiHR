import { apiClient } from "@/api/client";
import type { AuthUser, Role } from "@/types/auth";

/** Chỉ máy dev: backend chỉ có các API này khi APP_ENV=local (app/modules/dev_tools) */
export interface DevAccount {
  id: number;
  username: string;
  role: Role;
  full_name: string | null;
  position_title: string | null;
  department_name: string | null;
}

export async function listDevAccounts(adminPassword: string): Promise<DevAccount[]> {
  const { data } = await apiClient.post<DevAccount[]>("/dev-tools/accounts", { admin_password: adminPassword });
  return data;
}

export async function switchDevAccount(userId: number, adminPassword: string): Promise<{ token: string; user: AuthUser }> {
  const { data } = await apiClient.post<{ access_token: string }>("/dev-tools/switch", {
    user_id: userId,
    admin_password: adminPassword,
  });
  const { data: user } = await apiClient.get<AuthUser>("/auth/me", {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  return { token: data.access_token, user };
}
