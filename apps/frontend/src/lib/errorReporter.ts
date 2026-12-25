import { isAxiosError } from "axios";

import { reportClientError } from "@/api/systemLogs";
import { useAuthStore } from "@/store/authStore";

/** Lỗi lặp trong vòng lặp render không được làm ngập máy chủ */
const MAX_REPORTS = 20;
const sent = new Set<string>();

/**
 * Gửi lỗi giao diện về Nhật ký lỗi (Quản trị). Lỗi gọi API thì bỏ qua: backend đã tự ghi, rớt mạng thì api/client.ts lo.
 * Lỗi văng ra ngoài và lỗi trong React Query đã tự gửi; chỗ nào tự `catch` mà có thể gặp lỗi khác lỗi API thì gọi hàm này.
 */
export function reportError(error: unknown, componentStack?: string | null) {
  if (isAxiosError(error) || isAxiosError((error as { cause?: unknown } | null)?.cause)) return;
  if (!useAuthStore.getState().token) return;
  const err = error instanceof Error ? error : new Error(String(error));
  if (err.name === "AbortError" || err.name === "CanceledError") return;
  const key = `${err.name}:${err.message}`;
  if (sent.has(key) || sent.size >= MAX_REPORTS) return;
  sent.add(key);
  reportClientError({
    message: (err.message || err.name).slice(0, 2000),
    error_type: err.name.slice(0, 200),
    stack: err.stack?.slice(0, 20000),
    component_stack: componentStack?.slice(0, 10000),
  }).catch(() => undefined);
}

/** Gọi 1 lần ở main.tsx */
export function installErrorReporter() {
  window.addEventListener("error", (event) => {
    // Không có error: trình duyệt tự báo (ResizeObserver...) hoặc script ngoài, không có gì để tra
    if (event.error) reportError(event.error);
  });
  window.addEventListener("unhandledrejection", (event) => reportError(event.reason));
}
