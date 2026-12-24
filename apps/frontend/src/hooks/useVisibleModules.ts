import { useQuery } from "@tanstack/react-query";

import { listVisibleModules, type VisibleModule } from "@/api/access";
import { useAuthStore } from "@/store/authStore";

/**
 * Các chức năng chính người dùng hiện tại được xem (theo phân quyền chức danh/tài khoản).
 * Query key gắn token để đổi tài khoản là tải lại. Chưa đăng nhập -> `visible` = null (không
 * lọc; từng trang tự hiện màn "Cần đăng nhập").
 */
export function useVisibleModules() {
  const token = useAuthStore((state) => state.token);
  const query = useQuery({
    queryKey: ["visible-modules", token],
    queryFn: listVisibleModules,
    enabled: !!token,
    // Không cache: phân quyền đổi ở trang khác (hoặc admin khác) phải phản ánh ngay khi quay lại trang
  });

  const byKey: Map<string, VisibleModule> | null = query.data
    ? new Map(query.data.map((m) => [m.key, m]))
    : null;

  return {
    /** null = chưa đăng nhập hoặc chưa tải xong */
    visible: token ? byKey : null,
    isLoading: !!token && query.isLoading,
    isLoggedIn: !!token,
  };
}
