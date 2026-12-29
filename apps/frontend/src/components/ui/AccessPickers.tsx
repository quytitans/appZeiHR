import { useState } from "react";

import { hasTargets, type AccessOptions, type AccessTargets } from "@/api/access";
import { MultiSelectList } from "@/components/ui/MultiSelectList";
import { POSITION_LEVEL_LABELS, POSITION_LEVELS, type PositionLevel } from "@/types/personnel";

/** Lựa chọn đang sửa trong popup phân quyền */
export interface AccessSelection {
  departments: Set<number>;
  positions: Set<number>;
  levels: Set<PositionLevel>;
  users: Set<number>;
}

export const NO_SELECTION: AccessSelection = { departments: new Set(), positions: new Set(), levels: new Set(), users: new Set() };

export const selectionOf = (rule: AccessTargets): AccessSelection => ({
  departments: new Set(rule.department_ids),
  positions: new Set(rule.position_ids),
  levels: new Set(rule.levels),
  users: new Set(rule.user_ids),
});

export const selectionIds = (selection: AccessSelection): AccessTargets => ({
  department_ids: [...selection.departments],
  position_ids: [...selection.positions],
  levels: [...selection.levels],
  user_ids: [...selection.users],
});

export const isEmptySelection = (s: AccessSelection) => !hasTargets(selectionIds(s));

type Column = "departments" | "titles" | "users";
const COLUMNS: { key: Column; label: string }[] = [
  { key: "departments", label: "Phòng ban" },
  { key: "titles", label: "Chức danh" },
  { key: "users", label: "Tài khoản" },
];

const LEVEL_OPTIONS = POSITION_LEVELS.map((level) => ({ id: level, label: POSITION_LEVEL_LABELS[level] }));

/**
 * 3 cột chọn của mọi popup phân quyền: phòng ban, chức danh / Zei Level (2 tab chuyển qua lại, chọn ở tab nào cũng
 * được giữ), tài khoản. Máy tính: 3 cột cạnh nhau; điện thoại: 3 tab (kèm số đã chọn) để không phải cuộn dài.
 */
export function AccessPickers({
  options,
  selection,
  onChange,
  disabled = false,
  single = false,
}: {
  options: AccessOptions | undefined;
  selection: AccessSelection;
  onChange: (next: AccessSelection) => void;
  disabled?: boolean;
  /**
   * Chọn 1 góc nhìn (popup View By) thay vì chọn nhiều đối tượng được quyền: mỗi danh sách tối đa 1 mục, chức danh và
   * Zei Level loại trừ nhau, cột tài khoản chỉ còn người khớp phòng ban + chức danh / level đang chọn.
   */
  single?: boolean;
}) {
  const [column, setColumn] = useState<Column>("departments");
  // Mở sẵn tab đang có lựa chọn
  const [titleTab, setTitleTab] = useState<"positions" | "levels">(
    selection.levels.size > 0 && selection.positions.size === 0 ? "levels" : "positions",
  );

  // Quan hệ HOẶC: thuộc phòng ban / chức danh / Zei Level đang chọn là đã có quyền -> tick sẵn ở cột tài khoản.
  // Chỉ để hiển thị, KHÔNG lưu vào danh sách tài khoản: người đổi phòng / vào mới thì quyền tự theo.
  const accounts = (options?.accounts ?? []).filter(
    (a) =>
      !single ||
      ((!selection.departments.size || (a.department_id !== null && selection.departments.has(a.department_id))) &&
        (!selection.positions.size || (a.position_id !== null && selection.positions.has(a.position_id))) &&
        (!selection.levels.size || (a.position_level !== null && selection.levels.has(a.position_level)))),
  );
  const reasons = new Map<number, string>();
  for (const a of single ? [] : accounts) {
    const via = [
      a.department_id !== null && selection.departments.has(a.department_id) && "phòng ban",
      a.position_id !== null && selection.positions.has(a.position_id) && "chức danh",
      a.position_level !== null && selection.levels.has(a.position_level) && "Zei Level",
    ].filter(Boolean);
    if (via.length) reasons.set(a.id, `Theo ${via.join(", ")} đã chọn`);
  }

  // Chọn Zei Level thì các chức danh thuộc level đó tick sẵn ở tab Chức danh (cũng chỉ hiển thị). Một chiều: chọn
  // chức danh KHÔNG tick ngược sang Zei Level (user chốt).
  const positions = options?.positions ?? [];
  const byLevel = (p: { level: PositionLevel }) => !single && selection.levels.has(p.level);
  const positionsByLevel = positions.filter(byLevel);
  const tabCounts = {
    positions: new Set([...positionsByLevel.map((p) => p.id), ...selection.positions]).size,
    levels: selection.levels.size,
  };

  // Tài khoản: số người thực được quyền = theo phòng ban / chức danh / Zei Level + chọn riêng (không đếm trùng)
  const userCount = new Set([...reasons.keys(), ...selection.users]).size;
  const counts: Record<Column, number> = {
    departments: selection.departments.size,
    titles: selection.positions.size + selection.levels.size,
    users: userCount,
  };
  /** single: mục vừa tick thay cho mục cũ; đổi nhóm thì bỏ người đang chọn (có thể không còn thuộc nhóm) */
  const pick = <T,>(before: Set<T>, next: Set<T>) => (single ? new Set([...next].filter((v) => !before.has(v))) : next);
  const change = (part: Partial<AccessSelection>) => onChange({ ...selection, ...(single && !part.users && { users: new Set<number>() }), ...part });

  const hiddenOnPhone = (key: Column) => (column === key ? "" : "max-md:hidden");

  return (
    <div className={disabled ? "pointer-events-none opacity-40" : ""}>
      <div className="mb-3 flex rounded-lg border border-slate-300 bg-white p-0.5 md:hidden" role="group" aria-label={single ? "Chọn theo" : "Phân quyền theo"}>
        {COLUMNS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setColumn(key)}
            aria-pressed={column === key}
            className={`flex min-h-[2.5rem] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              column === key ? "bg-brand-700 text-white" : "text-slate-600"
            }`}
          >
            {label}
            {counts[key] > 0 && (
              <span className={`rounded-full px-1.5 text-xs ${column === key ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}>
                {counts[key]}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <MultiSelectList
          title="Phòng ban"
          options={(options?.departments ?? []).map((d) => ({ id: d.id, label: d.name }))}
          selected={selection.departments}
          onChange={(next) => change({ departments: pick(selection.departments, next) })}
          placeholder="Lọc phòng ban..."
          className={hiddenOnPhone("departments")}
        />

        <div className={`flex min-h-0 min-w-0 flex-col rounded-xl border border-slate-200 ${hiddenOnPhone("titles")}`}>
          <div className="flex border-b border-slate-200" role="group" aria-label="Chọn theo chức danh hoặc Zei Level">
            {(
              [
                ["positions", "Chức danh"],
                ["levels", "Zei Level"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTitleTab(key)}
                aria-pressed={titleTab === key}
                className={`-mb-px flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-2 pb-1.5 pt-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 max-md:min-h-[2.5rem] ${
                  titleTab === key ? "border-brand-700 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
                {tabCounts[key] > 0 && (
                  <span className="rounded-full bg-brand-50 px-1.5 text-xs font-medium text-brand-700">{tabCounts[key]}</span>
                )}
              </button>
            ))}
          </div>
          {titleTab === "positions" ? (
            <MultiSelectList
              key="positions"
              bare
              title="Chức danh"
              options={positions.map((p) => ({
                id: p.id,
                label: p.title,
                lockedReason: byLevel(p) ? `Theo Zei Level ${POSITION_LEVEL_LABELS[p.level]}` : undefined,
              }))}
              selected={selection.positions}
              onChange={(next) => change({ positions: pick(selection.positions, next), ...(single && { levels: new Set<PositionLevel>() }) })}
              placeholder="Lọc chức danh..."
            />
          ) : (
            <MultiSelectList
              key="levels"
              bare
              title="Zei Level"
              options={LEVEL_OPTIONS}
              selected={selection.levels}
              onChange={(next) => change({ levels: pick(selection.levels, next), ...(single && { positions: new Set<number>() }) })}
              placeholder="Lọc Zei Level..."
            />
          )}
        </div>

        <MultiSelectList
          title="Tài khoản nhân sự"
          options={accounts.map((a) => ({
            id: a.id,
            label: a.full_name || a.username,
            hint: [a.full_name ? a.username : null, a.position_title].filter(Boolean).join(" · ") || undefined,
            lockedReason: reasons.get(a.id),
          }))}
          selected={selection.users}
          onChange={(next) => change({ users: pick(selection.users, next) })}
          placeholder="Lọc tên, tài khoản..."
          className={hiddenOnPhone("users")}
          countText={single ? `${accounts.length} người` : `${userCount} người`}
        />
      </div>
    </div>
  );
}
