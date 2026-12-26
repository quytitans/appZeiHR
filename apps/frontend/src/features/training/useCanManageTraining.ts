import { useVisibleModules } from "@/hooks/useVisibleModules";

/** Được phân quyền Đào tạo nội bộ = quản lý toàn bộ câu hỏi, đề thi, kết quả. Người khác chỉ thấy đề của mình.
 *  Dùng bên trong ModuleGuard nên danh sách quyền đã tải xong. */
export function useCanManageTraining(): boolean {
  const { visible } = useVisibleModules();
  return !!visible?.get("training")?.can_manage;
}
