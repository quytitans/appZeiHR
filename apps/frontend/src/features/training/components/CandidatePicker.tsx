import { useMemo, useState } from "react";

import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { checkboxClass, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { matchesAllWords } from "@/lib/text";
import { candidateName, type Candidate } from "@/types/exam";
import { POSITION_LEVEL_LABELS, POSITION_LEVELS, STATUS_LABELS } from "@/types/personnel";

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

const NO_FILTERS = { department: "", position: "", level: "", status: "", seniority: "", picked: "" };
type Filters = typeof NO_FILTERS;

/** Ngày cách đây `months` tháng, dạng yyyy-mm-dd để so sánh thẳng với start_date */
function monthsAgo(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Thâm niên; chưa nhập ngày vào làm thì không thuộc nhóm nào */
const SENIORITY: Record<string, { label: string; match: (start: string) => boolean }> = {
  new: { label: "Dưới 3 tháng", match: (s) => s > monthsAgo(3) },
  mid: { label: "Từ 3 tháng đến 1 năm", match: (s) => s <= monthsAgo(3) && s > monthsAgo(12) },
  old: { label: "Từ 1 năm trở lên", match: (s) => s <= monthsAgo(12) },
};

/** Các giá trị có thật trong danh sách tài khoản, kèm số người */
function groupBy(people: Candidate[], id: (c: Candidate) => number | null, label: (c: Candidate) => string | null) {
  const groups = new Map<number, { id: number; label: string; count: number }>();
  for (const person of people) {
    const key = id(person);
    if (key === null) continue;
    const group = groups.get(key) ?? { id: key, label: label(person) ?? "", count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "vi"));
}

/** Bảng chọn người thi: lọc theo thuộc tính rồi chọn cả nhóm, lọc tiếp nhóm khác thì cộng dồn. Dùng ở popup Người thi
 *  của kỳ và form Tạo kỳ khảo sát. */
export function CandidatePicker({
  options,
  selected,
  onChange,
  isFixed: fixed = () => false,
}: {
  options: Candidate[];
  selected: Set<number>;
  onChange: (selected: Set<number>) => void;
  /** Người không bỏ ra được (đã làm bài) */
  isFixed?: (id: number) => boolean;
}) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const departments = useMemo(() => groupBy(options, (c) => c.department_id, (c) => c.department_name), [options]);
  // Chỉ hiện chức danh có trong phòng ban đang lọc
  const positions = useMemo(
    () =>
      groupBy(
        filters.department ? options.filter((c) => String(c.department_id) === filters.department) : options,
        (c) => c.position_id,
        (c) => c.position_title,
      ),
    [options, filters.department],
  );

  const keyword = search.trim();
  const visible = options.filter(
    (c) =>
      (!filters.department || String(c.department_id) === filters.department) &&
      (!filters.position || String(c.position_id) === filters.position) &&
      (!filters.level || c.level === filters.level) &&
      (!filters.status || c.work_status === filters.status) &&
      (!filters.seniority || (c.start_date !== null && SENIORITY[filters.seniority].match(c.start_date))) &&
      (!filters.picked || selected.has(c.id) === (filters.picked === "yes")) &&
      (!keyword || matchesAllWords(`${c.full_name ?? ""} ${c.username}`, keyword)),
  );
  const visibleSelected = visible.filter((c) => selected.has(c.id)).length;
  const allVisible = visible.length > 0 && visibleSelected === visible.length;
  const activeFilters = Object.values(filters).filter(Boolean).length;

  function setFilter(key: keyof Filters, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value, ...(key === "department" ? { position: "" } : {}) }));
  }

  function toggle(id: number) {
    if (fixed(id)) return;
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  }

  function toggleVisible() {
    const next = new Set(selected);
    for (const c of visible) {
      if (!allVisible) next.add(c.id);
      else if (!fixed(c.id)) next.delete(c.id);
    }
    onChange(next);
  }

  const filterSelect = (key: keyof Filters, all: string, items: { value: string; label: string }[]) => (
    <select value={filters[key]} onChange={(e) => setFilter(key, e.target.value)} aria-label={all} className={selectClass}>
      <option value="">{all}</option>
      {items.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon
            name="search"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, tài khoản"
            aria-label="Tìm theo tên, tài khoản"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
          />
        </div>
        <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
      </div>
      <div className={`mt-2 ${filterPanelClass(showFilters).replace("sm:contents", "sm:grid sm:grid-cols-3")}`}>
        {filterSelect(
          "department",
          "Cơ sở, phòng",
          departments.map((d) => ({ value: String(d.id), label: `${d.label} (${d.count})` })),
        )}
        {filterSelect(
          "position",
          "Chức danh",
          positions.map((p) => ({ value: String(p.id), label: `${p.label} (${p.count})` })),
        )}
        {filterSelect(
          "level",
          "Zei Level",
          POSITION_LEVELS.map((l) => ({ value: l, label: POSITION_LEVEL_LABELS[l] })),
        )}
        {filterSelect("status", "Trạng thái", [
          { value: "active", label: STATUS_LABELS.active },
          { value: "probation", label: STATUS_LABELS.probation },
        ])}
        {filterSelect(
          "seniority",
          "Thâm niên",
          Object.entries(SENIORITY).map(([value, { label }]) => ({ value, label })),
        )}
        {filterSelect("picked", "Đã / chưa chọn", [
          { value: "yes", label: "Đã chọn" },
          { value: "no", label: "Chưa chọn" },
        ])}
      </div>

      <div className="mt-3 rounded-xl border border-slate-200">
        <div className="flex min-h-[2.75rem] items-center gap-3 border-b border-slate-200 bg-brand-50/70 px-3 text-sm">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 font-medium text-slate-800">
            <SelectAllCheckbox
              checked={allVisible}
              indeterminate={visibleSelected > 0 && !allVisible}
              disabled={visible.length === 0}
              onChange={toggleVisible}
              label={`Chọn cả ${visible.length} người đang hiện`}
            />
            Chọn cả {visible.length} người
          </label>
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => setFilters(NO_FILTERS)}
              className="min-h-[2.5rem] shrink-0 rounded-lg px-2 text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Bỏ lọc
            </button>
          )}
        </div>
        <ul className="divide-y divide-slate-100 sm:max-h-[42vh] sm:overflow-y-auto">
          {visible.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-slate-400">Không có tài khoản phù hợp.</li>
          )}
          {visible.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 px-3 py-2 hover:bg-brand-50/40">
                <input
                  type="checkbox"
                  checked={selected.has(c.id)}
                  onChange={() => toggle(c.id)}
                  disabled={fixed(c.id)}
                  className={`${checkboxClass} shrink-0`}
                />
                <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
                  <span className="block text-sm text-slate-900 [overflow-wrap:anywhere]">
                    {candidateName(c)}
                    {c.full_name && <span className="text-slate-400"> · {c.username}</span>}
                    {fixed(c.id) && <span className="text-xs text-slate-500"> · Đã làm bài</span>}
                  </span>
                  <span className="hidden truncate text-sm text-slate-600 sm:block">{c.position_title ?? "—"}</span>
                  <span className="hidden truncate text-sm text-slate-600 sm:block">{c.department_name ?? "—"}</span>
                  <span className="block text-xs text-slate-500 [overflow-wrap:anywhere] sm:hidden">
                    {[c.position_title, c.department_name].filter(Boolean).join(" · ") || "Chưa có hồ sơ nhân sự"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
