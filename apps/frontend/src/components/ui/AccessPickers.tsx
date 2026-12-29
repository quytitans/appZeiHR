import { useState } from "react";

import type { AccessOptions, AccessRule } from "@/api/access";
import { MultiSelectList, type MultiSelectOption } from "@/components/ui/MultiSelectList";

/** Lựa chọn đang sửa trong popup phân quyền */
export interface AccessSelection {
  departments: Set<number>;
  positions: Set<number>;
  users: Set<number>;
}

type RuleIds = Omit<AccessRule, "is_blocked">;

export const NO_SELECTION: AccessSelection = { departments: new Set(), positions: new Set(), users: new Set() };

export const selectionOf = (rule: RuleIds): AccessSelection => ({
  departments: new Set(rule.department_ids),
  positions: new Set(rule.position_ids),
  users: new Set(rule.user_ids),
});

export const selectionIds = (selection: AccessSelection): RuleIds => ({
  department_ids: [...selection.departments],
  position_ids: [...selection.positions],
  user_ids: [...selection.users],
});

export const isEmptySelection = (s: AccessSelection) => s.departments.size + s.positions.size + s.users.size === 0;

const LISTS: { key: keyof AccessSelection; title: string; shortTitle: string; placeholder: string }[] = [
  { key: "departments", title: "Phòng ban", shortTitle: "Phòng ban", placeholder: "Lọc phòng ban..." },
  { key: "positions", title: "Chức danh", shortTitle: "Chức danh", placeholder: "Lọc chức danh..." },
  { key: "users", title: "Tài khoản nhân sự", shortTitle: "Tài khoản", placeholder: "Lọc tên, tài khoản..." },
];

/**
 * 3 danh sách chọn phòng ban / chức danh / tài khoản của mọi popup phân quyền. Máy tính: 3 cột cạnh nhau;
 * điện thoại: 3 tab (kèm số đã chọn) để không phải cuộn qua từng danh sách.
 */
export function AccessPickers({
  options,
  selection,
  onChange,
  disabled = false,
}: {
  options: AccessOptions | undefined;
  selection: AccessSelection;
  onChange: (next: AccessSelection) => void;
  disabled?: boolean;
}) {
  const [tab, setTab] = useState<keyof AccessSelection>("departments");

  // Quan hệ HOẶC: thuộc phòng ban / chức danh đang chọn là đã có quyền -> tick sẵn ở cột tài khoản, đưa lên đầu.
  // Chỉ để hiển thị, KHÔNG lưu vào danh sách tài khoản: người đổi phòng / vào mới thì quyền tự theo.
  const accounts = options?.accounts ?? [];
  const reasons = new Map<number, string>();
  for (const a of accounts) {
    const via = [
      a.department_id !== null && selection.departments.has(a.department_id) && "phòng ban",
      a.position_id !== null && selection.positions.has(a.position_id) && "chức danh",
    ].filter(Boolean);
    if (via.length) reasons.set(a.id, `Theo ${via.join(", ")} đã chọn`);
  }
  const inherited = accounts.filter((a) => reasons.has(a.id));
  const others = accounts.filter((a) => !reasons.has(a.id));

  const items: Record<keyof AccessSelection, MultiSelectOption[]> = {
    departments: (options?.departments ?? []).map((d) => ({ id: d.id, label: d.name })),
    positions: (options?.positions ?? []).map((p) => ({ id: p.id, label: p.title })),
    users: [...inherited, ...others].map((a) => ({
      id: a.id,
      label: a.full_name || a.username,
      hint: [a.full_name ? a.username : null, a.position_title].filter(Boolean).join(" · ") || undefined,
      lockedReason: reasons.get(a.id),
    })),
  };
  // Số người thực được quyền = theo phòng ban / chức danh + chọn riêng (không đếm trùng)
  const counts: Record<keyof AccessSelection, number> = {
    departments: selection.departments.size,
    positions: selection.positions.size,
    users: new Set([...reasons.keys(), ...selection.users]).size,
  };

  return (
    <div className={disabled ? "pointer-events-none opacity-40" : ""}>
      <div className="mb-3 flex rounded-lg border border-slate-300 bg-white p-0.5 md:hidden" role="group" aria-label="Phân quyền theo">
        {LISTS.map(({ key, shortTitle }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={`flex min-h-[2.5rem] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              tab === key ? "bg-brand-700 text-white" : "text-slate-600"
            }`}
          >
            {shortTitle}
            {counts[key] > 0 && (
              <span className={`rounded-full px-1.5 text-xs ${tab === key ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}>
                {counts[key]}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {LISTS.map(({ key, title, placeholder }) => (
          <MultiSelectList
            key={key}
            title={title}
            options={items[key]}
            selected={selection[key]}
            onChange={(next) => onChange({ ...selection, [key]: next })}
            placeholder={placeholder}
            className={tab === key ? "" : "max-md:hidden"}
            countText={key === "users" ? `${counts.users} người` : undefined}
          />
        ))}
      </div>
    </div>
  );
}
