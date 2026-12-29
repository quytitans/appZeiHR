import { apiClient } from "@/api/client";

/** Tài khoản admin khác - chỉ admin chính gọi được các API này */
export interface AdminAccount {
  id: number;
  username: string;
  is_active: boolean;
  must_change_password: boolean;
}

export interface AdminAccountChanges {
  username?: string;
  password?: string;
  is_active?: boolean;
}

export async function listAdminAccounts(): Promise<AdminAccount[]> {
  const { data } = await apiClient.get<AdminAccount[]>("/users/admins");
  return data;
}

export async function createAdminAccount(username: string, password: string): Promise<AdminAccount> {
  const { data } = await apiClient.post<AdminAccount>("/users/admins", { username, password });
  return data;
}

export async function updateAdminAccount(id: number, changes: AdminAccountChanges): Promise<AdminAccount> {
  const { data } = await apiClient.patch<AdminAccount>(`/users/admins/${id}`, changes);
  return data;
}

export async function deleteAdminAccount(id: number): Promise<void> {
  await apiClient.delete(`/users/admins/${id}`);
}
