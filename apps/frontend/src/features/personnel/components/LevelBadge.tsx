import { POSITION_LEVEL_LABELS, type PositionLevel } from "@/types/personnel";

/** Quản lý (từ Trưởng nhóm trở lên) tô màu thương hiệu, Nhân viên để màu trung tính cho danh sách đỡ rối */
const STYLES: Record<PositionLevel, string> = {
  staff: "bg-slate-100 text-slate-600",
  team_lead: "bg-brand-50 text-brand-700",
  department_head: "bg-brand-100 text-brand-700",
  director: "bg-brand-700 text-white",
  ceo: "bg-brand-900 text-white",
};

export function LevelBadge({ level }: { level: PositionLevel }) {
  return (
    <span
      title={`Zei Level: ${POSITION_LEVEL_LABELS[level]}`}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[level]}`}
    >
      {POSITION_LEVEL_LABELS[level]}
    </span>
  );
}
