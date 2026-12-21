import { Icon } from "@/components/ui/Icon";
import type { SortDir } from "@/types/documents";

/** Tiêu đề cột bấm để sắp xếp */
export function SortHeader<Field extends string>({
  label,
  field,
  sortBy,
  sortDir,
  onSortChange,
}: {
  label: string;
  field: Field;
  sortBy: Field;
  sortDir: SortDir;
  onSortChange: (field: Field) => void;
}) {
  const active = sortBy === field;
  return (
    <button
      type="button"
      onClick={() => onSortChange(field)}
      className={`inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide ${
        active ? "text-brand-700" : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {label}
      <Icon
        name="sort"
        className={`h-3.5 w-3.5 transition-transform ${active && sortDir === "desc" ? "rotate-180" : ""} ${
          active ? "" : "opacity-40"
        }`}
      />
    </button>
  );
}
