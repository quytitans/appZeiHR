import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Chức năng yêu thích ở trang chủ, lưu theo từng tài khoản (key = user id, "guest" khi chưa
 * đăng nhập). Hiện chỉ lưu ở localStorage của trình duyệt - đổi máy/trình duyệt sẽ không
 * mang theo; nếu cần đồng bộ thì chuyển sang lưu ở backend.
 */
interface FavoritesState {
  byUser: Record<string, string[]>;
  toggle: (userKey: string, moduleKey: string) => void;
}

export const useFavoritesStore = create<FavoritesState>()(
  persist(
    (set) => ({
      byUser: {},
      toggle: (userKey, moduleKey) =>
        set((state) => {
          const current = state.byUser[userKey] ?? [];
          const next = current.includes(moduleKey)
            ? current.filter((k) => k !== moduleKey)
            : [...current, moduleKey];
          return { byUser: { ...state.byUser, [userKey]: next } };
        }),
    }),
    { name: "zei-favorites" },
  ),
);
