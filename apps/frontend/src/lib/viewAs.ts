import type { AuthUser } from "@/types/auth";

/**
 * View By: admin xem tạm app dưới góc nhìn của người khác (chỉ xem, máy chủ chặn mọi thao tác ghi - xem
 * app/common/view_as.py). Lưu ở sessionStorage: chỉ áp dụng cho tab đang mở, đóng tab là hết.
 * Vào / thoát đều tải lại trang để không còn sót dữ liệu đã tải bằng quyền khác.
 */
export interface ViewAsState {
  /** Giá trị header X-View-As: "user=12" hoặc "department=3&position=5" / "department=3&level=staff" */
  target: string;
  /** Tên hiện trên dải báo */
  label: string;
  /** Tài khoản được xem, do máy chủ trả */
  user: AuthUser;
}

/** Khớp VIEW_AS_READ_ONLY ở app/common/view_as.py */
export const VIEW_AS_READ_ONLY = "Đang ở chế độ View By nên chỉ xem được. Bấm Thoát ở đầu trang để thao tác.";

const KEY = "hkmedi-view-as";

export function getViewAs(): ViewAsState | null {
  const raw = sessionStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as ViewAsState) : null;
}

export function clearViewAs() {
  sessionStorage.removeItem(KEY);
}

export function enterViewAs(state: ViewAsState) {
  sessionStorage.setItem(KEY, JSON.stringify(state));
  window.location.assign("/");
}

export function exitViewAs() {
  clearViewAs();
  window.location.reload();
}
