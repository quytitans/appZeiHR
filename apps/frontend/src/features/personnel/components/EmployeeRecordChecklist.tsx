import { useState, type KeyboardEvent, type ReactNode } from "react";

import { Icon } from "@/components/ui/Icon";
import {
  EMPLOYEE_RECORD_LABELS,
  EXTRA_RECORD_NAME_MAX,
  MAX_EXTRA_RECORDS,
  RECORD_STATUS_LABELS,
  type EmployeeFormValues,
  type EmployeeRecordKey,
  type ExtraRecord,
  type RecordStatus,
} from "@/types/personnel";

const RECORD_KEYS = Object.keys(EMPLOYEE_RECORD_LABELS) as EmployeeRecordKey[];
const STATUSES = Object.keys(RECORD_STATUS_LABELS) as RecordStatus[];

const iconButtonClass =
  "rounded p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500";

/** So trùng tên: bỏ tiền tố "HS -", không phân biệt hoa thường và khoảng trắng thừa */
function nameKey(name: string): string {
  return cleanName(name)
    .toLocaleLowerCase("vi")
    .replace(/^hs\s*-\s*/, "");
}

function cleanName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Ô nhập tên giấy tờ (thêm dòng mới / đổi tên). Enter hoặc bấm ra ngoài = nhận, Esc = hủy. */
function RecordNameInput({
  initial = "",
  taken,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  /** Tên các giấy tờ khác trong bảng (đã qua nameKey) */
  taken: string[];
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const name = cleanName(value);
  const duplicated = name !== "" && taken.includes(nameKey(name));

  function submit() {
    if (duplicated) return;
    if (name) onSubmit(name);
    else onCancel();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault(); // không gửi cả form hồ sơ
      submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // không đóng popup đang chứa form
      onCancel();
    }
  }

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <input
          autoFocus
          value={value}
          maxLength={EXTRA_RECORD_NAME_MAX}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={submit}
          placeholder="Tên giấy tờ, vd: Lý lịch tư pháp"
          aria-label="Tên giấy tờ"
          aria-invalid={duplicated}
          className={`w-full max-w-sm rounded-lg border px-2.5 py-1.5 text-sm font-normal focus:outline-none focus:ring-2 ${
            duplicated
              ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
              : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
          }`}
        />
        {/* onMouseDown: giữ con trỏ trong ô, nếu không onBlur chạy trước khi nút nhận được click */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={submit}
          disabled={!name || duplicated}
          title="Xong"
          aria-label="Xong"
          className={`${iconButtonClass} disabled:pointer-events-none disabled:opacity-40`}
        >
          <Icon name="check" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onCancel}
          title="Hủy"
          aria-label="Hủy"
          className={iconButtonClass}
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>
      {duplicated && (
        <p role="alert" className="mt-1 text-xs font-normal text-red-600">
          Giấy tờ này đã có trong bảng
        </p>
      )}
    </div>
  );
}

function RecordRow({
  id,
  label,
  title,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  title: ReactNode;
  value: RecordStatus | "";
  onChange: (value: RecordStatus | "") => void;
  disabled: boolean;
}) {
  return (
    <tr className="hover:bg-slate-50/80">
      <th scope="row" className="break-words px-3 py-2 text-left font-medium text-slate-700">
        {title}
      </th>
      {STATUSES.map((status) => (
        <td key={status} className="p-0 text-center">
          <label className={`flex justify-center py-2.5 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
            <input
              type="radio"
              name={id}
              disabled={disabled}
              checked={value === status}
              onChange={() => onChange(status)}
              aria-label={`${label}: ${RECORD_STATUS_LABELS[status]}`}
              className={`h-4 w-4 ${status === "missing" ? "accent-red-600" : "accent-brand-700"}`}
            />
          </label>
        </td>
      ))}
      {!disabled && (
        <td className="px-2 text-center">
          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label={`Bỏ chọn ${label}`}
              className="rounded text-xs text-slate-400 hover:text-brand-700 hover:underline"
            >
              Bỏ chọn
            </button>
          )}
        </td>
      )}
    </tr>
  );
}

/**
 * Bảng kiểm hồ sơ giấy: mỗi loại giấy tờ chọn Đủ / Thiếu, hoặc để trống (chưa kiểm tra). Ngoài các loại mặc
 * định, HR tự thêm dòng cho riêng nhân viên này (đổi tên, xóa được). Lưu cùng lúc với cả form hồ sơ.
 */
export function EmployeeRecordChecklist({
  form,
  onChange,
  onExtraChange,
  disabled = false,
}: {
  form: EmployeeFormValues;
  onChange: (key: EmployeeRecordKey, value: RecordStatus | "") => void;
  onExtraChange: (records: ExtraRecord[]) => void;
  disabled?: boolean;
}) {
  /** Dòng đang nhập tên: vị trí trong hs_extra, "new" = dòng thêm mới */
  const [editing, setEditing] = useState<number | "new" | null>(null);

  const extra = form.hs_extra;
  const statuses = [...RECORD_KEYS.map((key) => form[key]), ...extra.map((r) => r.status)];
  const complete = statuses.filter((s) => s === "complete").length;
  const missing = statuses.filter((s) => s === "missing").length;

  const takenNames = (except?: number) => [
    ...Object.values(EMPLOYEE_RECORD_LABELS).map(nameKey),
    ...extra.filter((_, i) => i !== except).map((r) => nameKey(r.name)),
  ];
  const patchExtra = (index: number, patch: Partial<ExtraRecord>) =>
    onExtraChange(extra.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-brand-50/70 text-xs font-semibold text-slate-600">
            <th scope="col" className="px-3 py-2.5 text-left">
              Giấy tờ
              <span className="ml-2 font-normal text-slate-500">
                Đủ {complete}/{statuses.length}
                {missing > 0 && <span className="text-red-600"> · Thiếu {missing}</span>}
              </span>
            </th>
            {STATUSES.map((status) => (
              <th key={status} scope="col" className="w-14 px-2 py-2.5 text-center sm:w-24">
                {RECORD_STATUS_LABELS[status]}
              </th>
            ))}
            {!disabled && (
              <th scope="col" className="w-20 px-2 py-2.5">
                <span className="sr-only">Bỏ chọn</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {RECORD_KEYS.map((key) => (
            <RecordRow
              key={key}
              id={key}
              label={EMPLOYEE_RECORD_LABELS[key]}
              title={EMPLOYEE_RECORD_LABELS[key]}
              value={form[key]}
              onChange={(value) => onChange(key, value)}
              disabled={disabled}
            />
          ))}
          {extra.map((record, index) => (
            <RecordRow
              key={`extra-${index}`}
              id={`hs_extra_${index}`}
              label={record.name}
              title={
                editing === index && !disabled ? (
                  <RecordNameInput
                    initial={record.name}
                    taken={takenNames(index)}
                    onSubmit={(name) => {
                      patchExtra(index, { name });
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <span className="flex items-center gap-1">
                    <span className="min-w-0 break-words">{record.name}</span>
                    {!disabled && (
                      <span className="flex shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditing(index)}
                          title="Đổi tên"
                          aria-label={`Đổi tên ${record.name}`}
                          className={iconButtonClass}
                        >
                          <Icon name="edit" className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onExtraChange(extra.filter((_, i) => i !== index));
                            setEditing(null);
                          }}
                          title="Xóa dòng"
                          aria-label={`Xóa dòng ${record.name}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                        >
                          <Icon name="trash" className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    )}
                  </span>
                )
              }
              value={record.status ?? ""}
              onChange={(value) => patchExtra(index, { status: value || null })}
              disabled={disabled}
            />
          ))}
        </tbody>
      </table>
      {!disabled && (
        <div className="border-t border-slate-100 px-3 py-2">
          {editing === "new" ? (
            <RecordNameInput
              taken={takenNames()}
              onSubmit={(name) => {
                onExtraChange([...extra, { name, status: null }]);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : extra.length < MAX_EXTRA_RECORDS ? (
            <button
              type="button"
              onClick={() => setEditing("new")}
              className="-ml-1.5 inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Icon name="plus" className="h-4 w-4" />
              Thêm giấy tờ
            </button>
          ) : (
            <p className="py-1.5 text-xs text-slate-400">Đã đủ {MAX_EXTRA_RECORDS} giấy tờ thêm ngoài mặc định.</p>
          )}
        </div>
      )}
    </div>
  );
}
