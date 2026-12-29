import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { getViewAs, clearViewAs } from "@/lib/viewAs";
import type { AuthUser } from "@/types/auth";

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  setAuth: (token: string, user: AuthUser) => void;
  logout: () => void;
}

/**
 * Khi admin đang View By (lib/viewAs.ts), tab này dùng `user` của người được xem, token vẫn là của admin. Bản lưu trong
 * localStorage luôn giữ nguyên tài khoản admin; chỉ đăng xuất mới ghi xuống.
 */
const storage = createJSONStorage<AuthState>(() => ({
  getItem: (name) => {
    const raw = localStorage.getItem(name);
    const viewAs = getViewAs();
    if (!raw || !viewAs) return raw;
    const saved = JSON.parse(raw);
    return JSON.stringify({ ...saved, state: { ...saved.state, user: viewAs.user } });
  },
  setItem: (name, value) => {
    if (getViewAs()) {
      if (JSON.parse(value).state.token) return;
      clearViewAs();
    }
    localStorage.setItem(name, value);
  },
  removeItem: (name) => localStorage.removeItem(name),
}));

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setAuth: (token, user) => set({ token, user }),
      logout: () => set({ token: null, user: null }),
    }),
    { name: "hrm-auth", storage },
  ),
);
