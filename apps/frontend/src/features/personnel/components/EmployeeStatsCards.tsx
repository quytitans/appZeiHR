import { useQuery } from "@tanstack/react-query";

import { getEmployeeStats } from "@/api/personnel";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { EmployeePeriod, EmployeeStats, EmployeeStatusFilter } from "@/types/personnel";

/** Bộ lọc nhanh tương ứng 1 thẻ; bộ lọc rỗng = xem tất cả */
export interface QuickFilter {
  status?: EmployeeStatusFilter;
  period?: EmployeePeriod;
}

interface Card {
  key: keyof EmployeeStats;
  label: string;
  icon: IconName;
  filter: QuickFilter;
  tone: "brand" | "amber" | "red";
}

const CARDS: Card[] = [
  { key: "total", label: "Tổng nhân sự", icon: "personnel", filter: { status: "employed" }, tone: "brand" },
  { key: "active", label: "Đang làm việc", icon: "check", filter: { status: "active" }, tone: "brand" },
  { key: "probation", label: "Đang thử việc", icon: "history", filter: { status: "probation" }, tone: "amber" },
  { key: "joined_this_month", label: "Mới vào tháng này", icon: "plus", filter: { period: "joined_month" }, tone: "brand" },
  { key: "left_this_month", label: "Nghỉ việc tháng này", icon: "arrow-right", filter: { period: "left_month" }, tone: "red" },
];

const TONES = {
  brand: "bg-brand-50 text-brand-700",
  amber: "bg-amber-50 text-amber-600",
  red: "bg-red-50 text-red-600",
};

/** Thẻ thống kê nhanh đầu trang; bấm thẻ để lọc danh sách theo thẻ đó, bấm lại để bỏ lọc.
 *  "Tổng nhân sự" = đang làm việc + đang thử việc, không gồm người đã nghỉ việc. */
export function EmployeeStatsCards({ active, onSelect }: { active: QuickFilter; onSelect: (filter: QuickFilter) => void }) {
  const { data } = useQuery({ queryKey: ["employee-stats"], queryFn: getEmployeeStats });
  const isActive = (filter: QuickFilter) => filter.status === active.status && filter.period === active.period;

  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {CARDS.map((card) => {
        const selected = isActive(card.filter);
        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onSelect(selected ? {} : card.filter)}
            aria-pressed={selected}
            className={`flex items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition-colors ${
              selected ? "border-brand-500 ring-2 ring-brand-500/20" : "border-slate-200 hover:border-brand-200 hover:bg-brand-50/40"
            }`}
          >
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[card.tone]}`}>
              <Icon name={card.icon} className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-2xl font-bold tabular-nums text-slate-900">{data ? data[card.key] : "–"}</span>
              <span className="block truncate text-xs text-slate-500">{card.label}</span>
              {card.key === "probation" && !!data?.probation_overdue && (
                <span className="block truncate text-xs text-amber-700">{data.probation_overdue} người quá hạn</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
