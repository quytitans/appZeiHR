import type { LogLevel, LogSource, SystemLog } from "@/api/systemLogs";

/** Nhãn ngắn kiểu log; title = giải thích khi rê chuột */
export const LEVELS: Record<LogLevel, { tag: string; title: string; className: string }> = {
  error: { tag: "ERROR", title: "Hệ thống hỏng: lỗi code, database, Google Drive, giao diện", className: "text-red-400" },
  warning: { tag: "WARN", title: "Thao tác bị từ chối: dữ liệu sai, không đủ quyền...", className: "text-amber-400" },
};

export const SOURCES: Record<LogSource, { tag: string; label: string }> = {
  api: { tag: "api", label: "xử lý yêu cầu" },
  import: { tag: "import", label: "nhập từ Excel" },
  client: { tag: "client", label: "giao diện trình duyệt" },
  system: { tag: "system", label: "tác vụ của máy chủ" },
};

/** 2026-12-25 22:31:54 theo giờ máy người xem */
export function formatLogTime(value: string) {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function who(log: Pick<SystemLog, "username" | "user_name">) {
  if (!log.username) return "-";
  return log.user_name ? `${log.username} (${log.user_name})` : log.username;
}

/** Lỗi xảy ra ở đâu: request, hoặc trang đang mở với lỗi giao diện */
export function whereOf(log: Pick<SystemLog, "method" | "path" | "page" | "status_code">) {
  if (log.path) return [log.method, log.path, log.status_code && `→ ${log.status_code}`].filter(Boolean).join(" ");
  return log.page ? `page ${log.page}` : "";
}
