import { toast } from "@/lib/toast";
import type { BulkResult } from "@/types/training";

/** Báo kết quả thao tác hàng loạt: hết thì thành công; có dòng bị bỏ qua thì cảnh báo kèm lý do từng dòng. */
export function reportBulk(result: BulkResult, action: string, noun: string): void {
  const total = result.done + result.skipped.length;
  if (!result.skipped.length) {
    toast.success(`Đã ${action} ${result.done} ${noun}`);
    return;
  }
  const shown = result.skipped.slice(0, 3).map((s) => `${s.code}: ${s.reason}`);
  const more = result.skipped.length > shown.length ? `; và ${result.skipped.length - shown.length} mục khác` : "";
  toast.warning(
    `Đã ${action} ${result.done}/${total} ${noun}. Bỏ qua ${result.skipped.length}: ${shown.join("; ")}${more}`,
    { duration: 9000 },
  );
}
