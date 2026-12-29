import { Icon } from "@/components/ui/Icon";

/** Đạt (xanh lá) / Không đạt (đỏ) / null = Chờ chấm tự luận (vàng) */
export function OutcomeBadge({ passed }: { passed: boolean | null }) {
  if (passed === null) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        <Icon name="edit" className="h-3.5 w-3.5" />
        Chờ chấm
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        passed ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
      }`}
    >
      <Icon name={passed ? "check" : "close"} className="h-3.5 w-3.5" strokeWidth={2.5} />
      {passed ? "Đạt" : "Không đạt"}
    </span>
  );
}

/** Thanh % đạt được, có vạch ở mức cần đạt */
export function PercentBar({ percent, passPercent, passed }: { percent: number; passPercent: number; passed: boolean }) {
  return (
    <span className={`relative block h-2 rounded-full ${passed ? "bg-emerald-100" : "bg-red-100"}`} aria-hidden="true">
      <span
        className={`absolute inset-y-0 left-0 rounded-full ${passed ? "bg-emerald-500" : "bg-red-500"}`}
        style={{ width: `${percent}%` }}
      />
      <span
        className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded bg-slate-500"
        style={{ left: `${passPercent}%` }}
      />
    </span>
  );
}
