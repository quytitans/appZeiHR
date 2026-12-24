import {
  EMPLOYEE_RECORD_LABELS,
  RECORD_STATUS_LABELS,
  type EmployeeFormValues,
  type EmployeeRecordKey,
  type RecordStatus,
} from "@/types/personnel";

const RECORD_KEYS = Object.keys(EMPLOYEE_RECORD_LABELS) as EmployeeRecordKey[];
const STATUSES = Object.keys(RECORD_STATUS_LABELS) as RecordStatus[];

/** Bảng kiểm hồ sơ giấy: mỗi loại giấy tờ chọn Đủ / Thiếu, hoặc để trống (chưa kiểm tra) */
export function EmployeeRecordChecklist({
  form,
  onChange,
  disabled = false,
}: {
  form: EmployeeFormValues;
  onChange: (key: EmployeeRecordKey, value: RecordStatus | "") => void;
  disabled?: boolean;
}) {
  const complete = RECORD_KEYS.filter((key) => form[key] === "complete").length;
  const missing = RECORD_KEYS.filter((key) => form[key] === "missing").length;

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-brand-50/70 text-xs font-semibold text-slate-600">
            <th scope="col" className="px-3 py-2.5 text-left">
              Giấy tờ
              <span className="ml-2 font-normal text-slate-500">
                Đủ {complete}/{RECORD_KEYS.length}
                {missing > 0 && <span className="text-red-600"> · Thiếu {missing}</span>}
              </span>
            </th>
            {STATUSES.map((status) => (
              <th key={status} scope="col" className="w-16 px-2 py-2.5 text-center sm:w-24">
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
            <tr key={key} className="hover:bg-slate-50/80">
              <th scope="row" className="px-3 py-2 text-left font-medium text-slate-700">
                {EMPLOYEE_RECORD_LABELS[key]}
              </th>
              {STATUSES.map((status) => (
                <td key={status} className="p-0 text-center">
                  <label className={`flex justify-center py-2.5 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <input
                      type="radio"
                      name={key}
                      disabled={disabled}
                      checked={form[key] === status}
                      onChange={() => onChange(key, status)}
                      aria-label={`${EMPLOYEE_RECORD_LABELS[key]}: ${RECORD_STATUS_LABELS[status]}`}
                      className={`h-4 w-4 ${status === "missing" ? "accent-red-600" : "accent-brand-700"}`}
                    />
                  </label>
                </td>
              ))}
              {!disabled && (
                <td className="px-2 text-center">
                  {form[key] && (
                    <button
                      type="button"
                      onClick={() => onChange(key, "")}
                      aria-label={`Bỏ chọn ${EMPLOYEE_RECORD_LABELS[key]}`}
                      className="rounded text-xs text-slate-400 hover:text-brand-700 hover:underline"
                    >
                      Bỏ chọn
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
