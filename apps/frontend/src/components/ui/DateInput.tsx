import { useEffect, useId, useRef, useState } from "react";

import { Icon } from "@/components/ui/Icon";

/**
 * Ô chọn ngày tiếng Việt (dd/mm/yyyy + lịch T2..CN). Không dùng <input type="date"> vì định dạng
 * và chữ trong lịch phụ thuộc ngôn ngữ trình duyệt (máy tiếng Anh sẽ hiện mm/dd/yyyy).
 * Giá trị vào / ra: chuỗi ISO "yyyy-mm-dd" hoặc "" (chưa chọn).
 */

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseIso(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatViDate(value: string): string {
  const d = parseIso(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : "";
}

/** "5/1/2026", "05-01-2026", "05.01.2026" -> "2026-01-05"; sai -> null */
function parseViDate(text: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return toIsoDate(d);
}

export function DateInput({
  value,
  onChange,
  label,
  placeholder = "dd/mm/yyyy",
  min,
  max,
  className = "",
  id,
  disabled = false,
  inputClassName = "py-1.5",
  error = false,
  errorId,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Dùng cho aria-label và tiêu đề lịch, vd "Từ ngày" */
  label: string;
  placeholder?: string;
  /** Giới hạn chọn trong lịch (ISO) */
  min?: string;
  max?: string;
  className?: string;
  /** id của ô nhập, để gắn <label htmlFor> */
  id?: string;
  disabled?: boolean;
  /** Đệm dọc của ô nhập - đổi để cao bằng các ô khác trong form */
  inputClassName?: string;
  /** Viền đỏ khi form báo lỗi ô này (câu lỗi do form hiện bên dưới, id = errorId) */
  error?: boolean;
  errorId?: string;
}) {
  const [text, setText] = useState(formatViDate(value));
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const selected = parseIso(value);
  const [view, setView] = useState(() => {
    const base = selected ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const popupId = useId();

  useEffect(() => {
    setText(formatViDate(value));
    setInvalid(false);
    const d = parseIso(value);
    if (d) setView(new Date(d.getFullYear(), d.getMonth(), 1));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /** Enter: ngày sai thì báo đỏ để sửa; rời ô (blur): ngày sai thì trả lại ngày đang chọn */
  function commitText(revertIfInvalid = false) {
    if (!text.trim()) {
      setInvalid(false);
      if (value) onChange("");
      return;
    }
    const iso = parseViDate(text);
    if (!iso || (min && iso < min) || (max && iso > max)) {
      if (revertIfInvalid) {
        setText(formatViDate(value));
        setInvalid(false);
      } else {
        setInvalid(true);
      }
      return;
    }
    setInvalid(false);
    if (iso !== value) onChange(iso);
    else setText(formatViDate(iso));
  }

  function pick(d: Date) {
    onChange(toIsoDate(d));
    setOpen(false);
  }

  // Lưới 6 tuần, bắt đầu từ thứ Hai
  const firstWeekday = (view.getDay() + 6) % 7;
  const start = new Date(view.getFullYear(), view.getMonth(), 1 - firstWeekday);
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const todayIso = toIsoDate(new Date());

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div
        className={`flex items-center rounded-lg border focus-within:ring-2 ${disabled ? "bg-slate-50" : "bg-white"} ${
          invalid || error
            ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-500/30"
            : "border-slate-300 focus-within:border-brand-500 focus-within:ring-brand-500/30"
        }`}
      >
        <input
          id={id}
          disabled={disabled}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (invalid) setInvalid(false);
          }}
          onBlur={() => commitText(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitText();
            }
          }}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={invalid || error}
          aria-describedby={error ? errorId : undefined}
          title={invalid ? "Ngày không hợp lệ, nhập theo dạng ngày/tháng/năm" : undefined}
          inputMode="numeric"
          className={`w-full min-w-0 rounded-lg bg-transparent pl-3 text-sm focus:outline-none disabled:cursor-not-allowed disabled:text-slate-400 ${inputClassName}`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          aria-label={`Mở lịch chọn ${label.toLowerCase()}`}
          aria-expanded={open}
          aria-controls={popupId}
          className="mr-1 rounded p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700 disabled:pointer-events-none disabled:opacity-40"
        >
          <Icon name="calendar" className="h-4 w-4" />
        </button>
      </div>

      {invalid && (
        <p role="alert" className="absolute left-0 top-full z-20 mt-1 whitespace-nowrap rounded-md bg-red-600 px-2 py-1 text-xs text-white shadow">
          {parseViDate(text)
            ? min && parseViDate(text)! < min
              ? `Phải từ ${formatViDate(min)} trở đi`
              : `Phải trước hoặc bằng ${formatViDate(max!)}`
            : "Ngày không hợp lệ (ngày/tháng/năm)"}
        </p>
      )}

      {open && (
        <div
          id={popupId}
          role="dialog"
          aria-label={`Lịch chọn ${label.toLowerCase()}`}
          className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-lg max-sm:fixed max-sm:left-1/2 max-sm:top-1/2 max-sm:mt-0 max-sm:w-[19rem] max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:shadow-[0_0_0_100vmax_rgb(15_23_42/0.45)]"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}
              aria-label="Tháng trước"
              className="rounded p-1 text-slate-500 hover:bg-brand-50 hover:text-brand-700"
            >
              <Icon name="chevron-left" className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-slate-800">
              Tháng {view.getMonth() + 1}, {view.getFullYear()}
            </span>
            <button
              type="button"
              onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}
              aria-label="Tháng sau"
              className="rounded p-1 text-slate-500 hover:bg-brand-50 hover:text-brand-700"
            >
              <Icon name="chevron-right" className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium text-slate-400">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-sm">
            {days.map((d) => {
              const iso = toIsoDate(d);
              const inMonth = d.getMonth() === view.getMonth();
              const disabled = (!!min && iso < min) || (!!max && iso > max);
              const isSelected = iso === value;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(d)}
                  aria-label={formatViDate(iso)}
                  aria-pressed={isSelected}
                  className={`h-8 rounded-md transition-colors max-sm:h-10 disabled:cursor-not-allowed disabled:text-slate-300 ${
                    isSelected
                      ? "bg-brand-700 font-semibold text-white"
                      : iso === todayIso
                        ? "font-semibold text-brand-700 ring-1 ring-inset ring-brand-300 hover:bg-brand-50"
                        : inMonth
                          ? "text-slate-700 hover:bg-brand-50"
                          : "text-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-xs">
            <button
              type="button"
              onClick={() => pick(new Date())}
              disabled={(!!min && todayIso < min) || (!!max && todayIso > max)}
              className="rounded px-2 py-1 font-medium text-brand-700 hover:bg-brand-50 disabled:text-slate-300"
            >
              Hôm nay
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                Xóa ngày
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
