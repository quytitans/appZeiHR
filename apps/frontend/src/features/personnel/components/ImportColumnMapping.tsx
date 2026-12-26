import { Icon } from "@/components/ui/Icon";
import type { EmployeeImportColumn, EmployeeImportColumns, EmployeeImportMapping } from "@/types/personnel";

const columnName = (column: EmployeeImportColumn) => `${column.letter} · ${column.title || "(không có tên)"}`;

interface ImportColumnMappingProps {
  source: EmployeeImportColumns;
  mapping: EmployeeImportMapping;
  onChange: (mapping: EmployeeImportMapping) => void;
}

/** Bước ghép cột: trái = trường của nhân sự, phải = cột tương ứng trong file (đổi được bằng dropdown). */
export function ImportColumnMapping({ source, mapping, onChange }: ImportColumnMappingProps) {
  const fieldByColumn = new Map<number, string>();
  for (const { field, label } of source.fields) {
    const index = mapping[field];
    if (index != null) fieldByColumn.set(index, label);
  }
  const unused = source.columns.filter((column) => !fieldByColumn.has(column.index));

  /** 1 cột chỉ ghép cho 1 trường: chọn cột đang dùng ở trường khác thì chuyển sang trường này */
  function select(field: string, value: string) {
    const index = value === "" ? null : Number(value);
    const next = { ...mapping };
    if (index !== null) for (const key of Object.keys(next)) if (next[key] === index) next[key] = null;
    next[field] = index;
    onChange(next);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Đã ghép <strong className="text-brand-700">{fieldByColumn.size}</strong>/{source.fields.length} trường. Kiểm tra lại
        cột bên phải, cột nào chưa đúng thì chọn lại. Trường có dấu <span className="font-semibold text-red-600">*</span> bắt buộc phải
        có cột.
      </p>
      <div className="max-h-[48vh] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="sticky top-0 z-10 bg-brand-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-[38%] px-3 py-2 font-semibold">Trường của nhân sự</th>
              <th className="px-3 py-2 font-semibold">Cột trong file</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {source.fields.map(({ field, label, required }) => {
              const index = mapping[field] ?? null;
              const column = source.columns.find((item) => item.index === index);
              const missing = required && !column;
              return (
                <tr key={field} className={column ? "" : missing ? "bg-red-50" : "bg-amber-50/60"}>
                  <td className="px-3 py-2 align-top">
                    <label htmlFor={`import-${field}`} className="flex items-start gap-2 pt-1.5 font-medium text-slate-800">
                      <Icon
                        name={column ? "check" : "minus"}
                        className={`mt-0.5 h-4 w-4 shrink-0 ${column ? "text-brand-700" : missing ? "text-red-600" : "text-amber-600"}`}
                      />
                      <span>
                        {label}
                        {required && <span className="text-red-600"> *</span>}
                      </span>
                    </label>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      id={`import-${field}`}
                      value={index ?? ""}
                      onChange={(e) => select(field, e.target.value)}
                      className={`w-full rounded-lg border bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 ${
                        column ? "border-slate-300 text-slate-800" : missing ? "border-red-400 text-slate-500" : "border-amber-300 text-slate-500"
                      }`}
                    >
                      <option value="">{required ? "— Chọn cột —" : "Không lấy từ file (để trống)"}</option>
                      {source.columns.map((item) => {
                        const usedBy = item.index !== index && fieldByColumn.get(item.index);
                        return (
                          <option key={item.index} value={item.index}>
                            {columnName(item)}
                            {usedBy ? ` (đang ghép với ${usedBy})` : ""}
                          </option>
                        );
                      })}
                    </select>
                    {missing && <p className="mt-1 text-xs text-red-600">Bắt buộc, chưa chọn cột</p>}
                    {field === "position_level" && (
                      <p className="mt-1 text-xs text-slate-500">Tự lấy theo chức danh, chỉ cần cột này khi file có chức danh mới.</p>
                    )}
                    {column && (
                      <p className="mt-1 truncate text-xs text-slate-400" title={column.samples.join(" · ")}>
                        {column.samples.length ? `Ví dụ: ${column.samples.join(" · ")}` : "Cột chưa có dữ liệu"}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {unused.length > 0 && (
        <p className="text-xs text-slate-500">
          <span className="font-semibold text-slate-600">Cột trong file không dùng:</span> {unused.map(columnName).join(", ")}
        </p>
      )}
    </div>
  );
}
