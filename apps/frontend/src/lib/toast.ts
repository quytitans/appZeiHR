import { create } from "zustand";

/**
 * Thông báo nổi (toast) dùng chung toàn app - cách CHUẨN để báo kết quả ngắn sau 1 thao tác
 * ("Đã copy link", "Đã lưu", "Không xóa được ..."). Gọi ở bất kỳ đâu, kể cả ngoài component:
 *
 *   import { toast } from "@/lib/toast";
 *   toast.success("Đã lưu thay đổi");
 *   toast.error(getErrorDetail(err) ?? "Không lưu được");
 *   toast.warning("Tài liệu đang bị khóa");
 *
 * Hiển thị bởi <Toaster /> gắn 1 lần ở main.tsx (nằm trên cả Modal / ConfirmDialog).
 * Màu theo bộ nhận diện: success = navy (brand), error = red, warning = amber.
 */

export type ToastTone = "success" | "error" | "warning";

export interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
  /** ms trước khi tự ẩn; 0 = không tự ẩn */
  duration: number;
}

interface ToastOptions {
  duration?: number;
}

/** Thời gian mặc định: lỗi / cảnh báo hiện lâu hơn để kịp đọc */
const DEFAULT_DURATION: Record<ToastTone, number> = { success: 2500, warning: 4000, error: 5000 };
/** Tối đa số thông báo cùng lúc; cái cũ nhất bị đẩy ra */
const MAX_VISIBLE = 3;

interface ToastState {
  items: ToastItem[];
  push: (text: string, tone: ToastTone, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
  clear: () => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (text, tone, options) => {
    const id = nextId++;
    const item: ToastItem = { id, text, tone, duration: options?.duration ?? DEFAULT_DURATION[tone] };
    // Cùng nội dung bấm liên tiếp (vd copy 2 lần) -> thay cái cũ để không chồng trùng
    set((state) => ({
      items: [...state.items.filter((t) => !(t.text === text && t.tone === tone)), item].slice(-MAX_VISIBLE),
    }));
    return id;
  },
  dismiss: (id) => set((state) => ({ items: state.items.filter((t) => t.id !== id) })),
  clear: () => set({ items: [] }),
}));

export const toast = {
  success: (text: string, options?: ToastOptions) => useToastStore.getState().push(text, "success", options),
  error: (text: string, options?: ToastOptions) => useToastStore.getState().push(text, "error", options),
  warning: (text: string, options?: ToastOptions) => useToastStore.getState().push(text, "warning", options),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
  clear: () => useToastStore.getState().clear(),
};
