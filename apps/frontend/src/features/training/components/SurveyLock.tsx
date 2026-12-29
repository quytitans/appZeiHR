import { Icon } from "@/components/ui/Icon";
import type { SurveySummary } from "@/types/exam";

/** Nút ổ khóa trên từng dòng kỳ: vàng, đóng = đang khóa (bấm để mở); xám, mở = đang nhận bài (bấm để khóa) */
export function SurveyLockButton({
  survey,
  onClick,
  className = "p-2",
}: {
  survey: SurveySummary;
  onClick: () => void;
  className?: string;
}) {
  const label = survey.is_closed ? "Mở khóa kỳ" : "Khóa kỳ";
  return (
    <button
      type="button"
      title={survey.is_closed ? "Đang khóa, bấm để mở khóa" : label}
      aria-label={`${label} ${survey.code}`}
      aria-pressed={survey.is_closed}
      onClick={onClick}
      className={`rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${className} ${
        survey.is_closed
          ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
          : "text-slate-400 hover:bg-brand-50 hover:text-brand-700"
      }`}
    >
      <Icon name={survey.is_closed ? "lock" : "unlock"} className="h-4 w-4" />
    </button>
  );
}

/** Nhãn cạnh trạng thái Công khai / Bản nháp */
export function SurveyClosedBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
      <Icon name="lock" className="h-3 w-3" />
      Đã khóa
    </span>
  );
}

/** Dải báo ở đầu trang chi tiết của kỳ đang khóa */
export function SurveyClosedNotice({ survey, onUnlock }: { survey: SurveySummary; onUnlock: () => void }) {
  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
      <Icon name="lock" className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1">
        {survey.kind === "practice"
          ? "Kỳ đang khóa, không đánh giá thêm được. Kết quả đã có vẫn xem được."
          : "Kỳ đang khóa, không ai bắt đầu thi hay thi lại được. Kết quả đã có vẫn xem được."}
      </p>
      <button
        type="button"
        onClick={onUnlock}
        className="min-h-[2.5rem] shrink-0 rounded-lg px-2 font-semibold hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      >
        Mở khóa
      </button>
    </div>
  );
}
