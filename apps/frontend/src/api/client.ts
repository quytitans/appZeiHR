import axios from "axios";

import { useAuthStore } from "@/store/authStore";

/** Dev local: http://localhost:8001/api/v1 (VITE_API_URL). Server: để trống -> "/api/v1" cùng tên miền (Caddy
 *  chuyển /api sang backend), nhờ vậy 1 bản build dùng chung cho cả dev.hkmedione.com và hkmedione.com. */
const API_BASE_URL = import.meta.env.VITE_API_URL || "/api/v1";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  // Request đã tự gắn token (vd /auth/me lúc đăng nhập tài khoản mới) thì không ghi đè bằng token cũ
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * 401 từ bất kỳ API nào (token hết hạn sau ACCESS_TOKEN_EXPIRE_MINUTES, hoặc bị thu hồi) ->
 * tự đăng xuất ngay. Mọi trang cần đăng nhập đều tự render lại màn "Cần đăng nhập" khi
 * user/token về null, nên không cần điều hướng thủ công ở đây. Tránh để lỗi 401 hiển thị
 * nhầm thành "không kết nối được backend" như trước đây (xem feedback_browser_stale-content
 * debugging) - request tới /auth/login tự xử lý lỗi riêng ở LoginPage, logout() ở đây với
 * nó chỉ là no-op vô hại.
 */
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
    }
    // Tài khoản phải đổi mật khẩu mặc định -> bật cờ để ForcePasswordChangeGate hiện màn đổi mật khẩu
    if (error.response?.status === 403 && error.response?.data?.detail === "PASSWORD_CHANGE_REQUIRED") {
      const { token, user, setAuth } = useAuthStore.getState();
      if (token && user && !user.must_change_password) setAuth(token, { ...user, must_change_password: true });
    }
    return Promise.reject(error);
  },
);

/** Gốc domain của backend (bỏ hậu tố /api/v1), dùng để dựng URL tuyệt đối tới file tĩnh (/files/...). */
export const apiOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, "");

export function resolveFileUrl(path: string): string {
  return `${apiOrigin}${path}`;
}
