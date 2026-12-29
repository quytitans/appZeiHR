import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { normalizeText as normalize } from "@/lib/text";

export interface MultiSelectOption<T extends number | string = number> {
  id: T;
  label: string;
  hint?: string;
  /** Luôn hiện tick và không bỏ được ở đây (vd đã được quyền theo phòng ban) - ghi lý do */
  lockedReason?: string;
}

/** Danh sách checkbox chọn nhiều, có ô lọc không dấu. Mục đang tick luôn nằm trên cùng (user chốt). */
export function MultiSelectList<T extends number | string>({
  title,
  bare = false,
  options,
  selected,
  onChange,
  placeholder,
  className = "",
  countText = `Đã chọn ${selected.size}`,
}: {
  title: string;
  /** Không vẽ khung và tiêu đề - nơi gọi tự có khung riêng (vd cột có tab) */
  bare?: boolean;
  options: MultiSelectOption<T>[];
  selected: Set<T>;
  onChange: (next: Set<T>) => void;
  placeholder: string;
  className?: string;
  countText?: string;
}) {
  const [filter, setFilter] = useState("");

  const visible = useMemo(() => {
    const q = normalize(filter.trim());
    const matched = q ? options.filter((o) => normalize(`${o.label} ${o.hint ?? ""}`).includes(q)) : options;
    // Tự tay chọn -> được tick sẵn (lockedReason) -> chưa tick; trong mỗi phần giữ thứ tự gốc
    const rank = (o: MultiSelectOption<T>) => (o.lockedReason ? 1 : selected.has(o.id) ? 0 : 2);
    return [...matched].sort((a, b) => rank(a) - rank(b));
  }, [options, filter, selected]);

  // Mục vừa tick nhảy lên đầu nhưng danh sách giữ nguyên chỗ đang cuộn, để tick tiếp các mục bên cạnh
  const listRef = useRef<HTMLUListElement>(null);
  const scrollBefore = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (listRef.current && scrollBefore.current !== null) listRef.current.scrollTop = scrollBefore.current;
    scrollBefore.current = null;
  }, [selected]);

  function toggle(id: T) {
    scrollBefore.current = listRef.current?.scrollTop ?? null;
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  return (
    <div className={`flex min-h-0 min-w-0 flex-col ${bare ? "" : "rounded-xl border border-slate-200"} ${className}`}>
      {!bare && (
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <span className="text-xs text-slate-400">{countText}</span>
        </div>
      )}
      <div className="border-b border-slate-100 p-2">
        <div className="relative">
          <Icon
            name="search"
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={placeholder}
            aria-label={`Lọc ${title}`}
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
          />
        </div>
      </div>
      <ul ref={listRef} className="max-h-64 overflow-y-auto py-1 [overflow-anchor:none]">
        {visible.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-400">Không có kết quả</li>}
        {visible.map((o) => (
          <li key={o.id}>
            <label title={o.lockedReason} className={`${o.lockedReason ? "cursor-default" : "cursor-pointer"} flex items-start gap-2.5 px-3 py-1.5 hover:bg-slate-50 max-md:py-2.5`}>
              <input
                type="checkbox"
                checked={!!o.lockedReason || selected.has(o.id)}
                aria-disabled={!!o.lockedReason}
                onChange={() => !o.lockedReason && toggle(o.id)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
              />
              <span className="min-w-0">
                <span className="block text-sm text-slate-800">{o.label}</span>
                {o.lockedReason && <span className="block text-xs font-medium text-brand-700">{o.lockedReason}</span>}
                {o.hint && <span className="block text-xs text-slate-400 [overflow-wrap:anywhere]">{o.hint}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
