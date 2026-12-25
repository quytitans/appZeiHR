import type { StatusLevel, StatusLimits } from "@/api/systemStatus";
import { Icon } from "@/components/ui/Icon";

export const LEVELS: Record<StatusLevel, { label: string; icon: "check" | "alert"; badge: string; bar: string; stroke: string }> = {
  good: { label: "Tốt", icon: "check", badge: "bg-brand-50 text-brand-700 ring-brand-200", bar: "bg-brand-700", stroke: "stroke-brand-700" },
  warning: { label: "Cần chú ý", icon: "alert", badge: "bg-amber-50 text-amber-800 ring-amber-200", bar: "bg-amber-500", stroke: "stroke-amber-500" },
  bad: { label: "Kém", icon: "alert", badge: "bg-red-50 text-red-700 ring-red-200", bar: "bg-red-600", stroke: "stroke-red-600" },
};

export function LevelBadge({ level }: { level: StatusLevel }) {
  const { label, icon, badge } = LEVELS[level];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${badge}`}>
      <Icon name={icon} className="h-3 w-3" />
      {label}
    </span>
  );
}

/** Thang tốc độ 3 vùng bằng nhau (tốt / chú ý / kém), chấm tròn = kết quả đo. Không chia đều theo ms vì vùng tốt
 *  chỉ vài chục ms còn vùng kém tới vài giây. */
export function LatencyScale({ ms, limits, level }: { ms: number; limits: StatusLimits; level: StatusLevel }) {
  const [warn, bad] = limits;
  const third = 100 / 3;
  const position =
    ms < warn ? (ms / warn) * third : ms < bad ? third + ((ms - warn) / (bad - warn)) * third : 2 * third + Math.min(1, (ms - bad) / (bad * 2)) * third;
  return (
    <div aria-hidden="true">
      <div className="relative flex h-2 gap-0.5">
        <span className="flex-1 rounded-l-full bg-brand-200" />
        <span className="flex-1 bg-amber-200" />
        <span className="flex-1 rounded-r-full bg-red-200" />
        <span
          className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${LEVELS[level].bar}`}
          style={{ left: `${Math.min(98, Math.max(2, position))}%` }}
        />
      </div>
      <div className="relative mt-2 h-4 text-[11px] tabular-nums text-slate-500">
        <span className="absolute -translate-x-1/2" style={{ left: `${third}%` }}>{formatMs(warn)}</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${2 * third}%` }}>{formatMs(bad)}</span>
      </div>
    </div>
  );
}

export interface RingPart {
  percent: number;
  stroke: string;
}

/** Vòng dung lượng: các phần đã dùng tô màu, phần còn trống là nền nhạt; giữa vòng là số còn trống */
export function StorageRing({ parts, value, unit }: { parts: RingPart[]; value: string; unit: string }) {
  let start = 0;
  return (
    <div className="relative h-28 w-28 shrink-0 sm:h-40 sm:w-40">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r="43" fill="none" strokeWidth="9" className="stroke-brand-100" />
        {parts.map((part, index) => {
          const offset = start;
          start += part.percent;
          if (part.percent <= 0) return null;
          // Chừa khe nhỏ giữa 2 phần; phần quá bé vẫn vẽ 1 vạch để còn nhìn thấy
          return (
            <circle
              key={index}
              cx="50"
              cy="50"
              r="43"
              fill="none"
              strokeWidth="9"
              pathLength={100}
              strokeDasharray={`${Math.max(0.8, part.percent - 0.8)} 100`}
              strokeDashoffset={-offset}
              className={part.stroke}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-bold leading-none text-slate-900 sm:text-3xl">{value}</span>
        <span className="mt-1 text-xs text-slate-500">{unit}</span>
      </div>
    </div>
  );
}

/** Thanh mức dùng 0-100% kèm vạch ngưỡng "cần chú ý" và "kém" */
export function UsageBar({ percent, limits, level, label }: { percent: number; limits: StatusLimits; level: StatusLevel; label: string }) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="relative h-3 rounded-full bg-brand-100"
    >
      <span className={`absolute inset-y-0 left-0 rounded-full ${LEVELS[level].bar}`} style={{ width: `${Math.max(1.5, percent)}%` }} />
      <span className="absolute -inset-y-1 w-0.5 bg-amber-500 ring-1 ring-white" style={{ left: `${limits[0]}%` }} />
      <span className="absolute -inset-y-1 w-0.5 bg-red-600 ring-1 ring-white" style={{ left: `${limits[1]}%` }} />
    </div>
  );
}

const STRIP_DAYS = 14;

/** 14 ngày gần nhất, mỗi ô 1 ngày: có bản sao lưu / lỡ / chưa tới lịch hoặc trước khi bắt đầu sao lưu */
export function BackupStrip({ takenAt }: { takenAt: string[] }) {
  const done = new Set(takenAt.map((t) => t.slice(0, 10)));
  const first = [...done].sort()[0];
  // "sv-SE" cho dạng yyyy-mm-dd; luôn theo giờ Việt Nam như tên bản sao lưu
  const dayOf = (time: number) => new Date(time).toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  const now = Date.now();
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => dayOf(now - (STRIP_DAYS - 1 - i) * 86_400_000));
  const today = days[STRIP_DAYS - 1];
  return (
    <div>
      <ol className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1">
        {days.map((day) => {
          const state = done.has(day) ? "done" : day === today || !first || day < first ? "none" : "missed";
          const [, month, date] = day.split("-");
          const text = { done: "có bản sao lưu", missed: "không có bản sao lưu", none: day === today ? "chưa có bản hôm nay" : "chưa bật sao lưu" }[state];
          return (
            <li key={day} title={`${date}/${month}: ${text}`} className="text-center">
              <span
                className={`flex h-8 items-center justify-center rounded ${
                  state === "done" ? "bg-brand-700 text-white" : state === "missed" ? "bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-400" : "bg-slate-100"
                }`}
              >
                {state !== "none" && <Icon name={state === "done" ? "check" : "close"} className="h-3 w-3" />}
              </span>
              <span className="mt-1 block text-[11px] tabular-nums text-slate-500">{date}</span>
              <span className="sr-only">{text}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <Legend swatch="bg-brand-700">Đã sao lưu</Legend>
        <Legend swatch="bg-amber-100 ring-1 ring-inset ring-amber-400">Bị lỡ</Legend>
        <Legend swatch="bg-slate-200">Chưa có</Legend>
      </p>
    </div>
  );
}

function Legend({ swatch, children }: { swatch: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-sm ${swatch}`} />
      {children}
    </span>
  );
}

export function formatMs(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giây`;
  return ms < 1 ? "< 1 ms" : `${Math.round(ms)} ms`;
}
