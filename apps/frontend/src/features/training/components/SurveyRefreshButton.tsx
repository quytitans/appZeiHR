import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";

import { Icon } from "@/components/ui/Icon";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";

/** Máy chủ trả lời quá nhanh thì hiệu ứng chỉ chớp 1 cái, không ai kịp thấy là đã làm mới */
const MIN_BUSY_MS = 700;
const DONE_MS = 1600;

/** Làm mới số liệu của riêng 1 kỳ. Tiến trình hiện ngay trong nút (nền chạy đầy dần, rồi "Đã xong"), chỉ báo toast khi
 *  có vấn đề. onRefresh trả false = kỳ không còn trong danh sách đang xem. */
export function SurveyRefreshButton({
  code,
  onRefresh,
  className = "",
}: {
  code: string;
  onRefresh: () => Promise<boolean>;
  className?: string;
}) {
  const { mutate, reset, isPending, isSuccess } = useMutation({
    mutationFn: async () => {
      const [found] = await Promise.all([onRefresh(), new Promise((resolve) => setTimeout(resolve, MIN_BUSY_MS))]);
      return found;
    },
    onSuccess: (found) => {
      if (!found) toast.warning(`Kỳ ${code} đã bị xóa hoặc không còn khớp bộ lọc đang bật`);
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? `Không cập nhật được kỳ ${code}. Vui lòng thử lại.`),
  });
  useEffect(() => {
    if (!isSuccess) return;
    const timer = setTimeout(reset, DONE_MS);
    return () => clearTimeout(timer);
  }, [isSuccess, reset]);

  return (
    <button
      type="button"
      onClick={() => mutate()}
      disabled={isPending}
      aria-label={`Làm mới số liệu kỳ ${code}`}
      title="Lấy số liệu mới nhất của riêng kỳ này"
      className={`items-center justify-center overflow-hidden rounded-lg border text-xs font-semibold text-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:cursor-wait ${
        isSuccess ? "border-brand-300 bg-brand-100" : "border-brand-300 bg-white hover:border-brand-500 hover:bg-brand-50"
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 bg-brand-200 ${isPending ? "w-full transition-[width] duration-700 ease-out" : "w-0"}`}
      />
      <span className="relative inline-flex items-center gap-1" aria-live="polite">
        <Icon
          name={isSuccess ? "check" : "refresh"}
          className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`}
          strokeWidth={isSuccess ? 2.5 : undefined}
        />
        {isPending ? "Đang tải" : isSuccess ? "Đã xong" : "Làm mới"}
      </span>
    </button>
  );
}
