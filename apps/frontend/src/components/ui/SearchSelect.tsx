import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/ui/Icon";

export interface SearchSelectOption {
  value: string;
  label: string;
  /** Dòng phụ dưới nhãn (vd email tài khoản, chức danh) */
  description?: string;
  /** Chuỗi thêm để tìm (ngoài label + description) */
  keywords?: string;
}

interface SearchSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchSelectOption[];
  placeholder?: string;
  /** Nhãn của lựa chọn rỗng; bỏ trống = không cho chọn rỗng */
  emptyLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
  /** Nhãn hiển thị khi value không có trong options (vd nhân sự đã nghỉ việc) */
  fallbackLabel?: string;
}

const MAX_RESULTS = 50;

/** Bỏ dấu tiếng Việt + chữ thường để "tam" khớp "Tâm", "dang" khớp "Đặng" */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/**
 * Ô chọn có tìm kiếm: gõ để lọc ngay (theo nhãn, dòng phụ, từ khóa; không phân biệt dấu),
 * ↑/↓ để di chuyển, Enter để chọn, Esc để đóng.
 */
export function SearchSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "Gõ để tìm...",
  emptyLabel,
  disabled = false,
  loading = false,
  className = "",
  fallbackLabel,
}: SearchSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);

  const selected = options.find((o) => o.value === value);
  const selectedLabel = selected ? selected.label : value ? (fallbackLabel ?? "") : "";

  const indexed = useMemo(
    () => options.map((o) => ({ option: o, text: normalizeSearch(`${o.label} ${o.description ?? ""} ${o.keywords ?? ""}`) })),
    [options],
  );

  const results = useMemo(() => {
    const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
    const matched = terms.length ? indexed.filter((i) => terms.every((t) => i.text.includes(t))) : indexed;
    return matched.slice(0, MAX_RESULTS).map((i) => i.option);
  }, [indexed, query]);

  // Danh sách hiển thị: lựa chọn rỗng (nếu có, và khi không tìm) + kết quả
  const items: SearchSelectOption[] = useMemo(
    () => (emptyLabel !== undefined && !query.trim() ? [{ value: "", label: emptyLabel }, ...results] : results),
    [emptyLabel, query, results],
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${highlight}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  const openList = () => {
    if (disabled) return;
    setOpen(true);
    setQuery("");
    const current = items.findIndex((o) => o.value === value);
    setHighlight(current >= 0 ? current : 0);
  };

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const choose = (option: SearchSelectOption) => {
    onChange(option.value);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      e.preventDefault();
      openList();
      return;
    }
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const option = items[highlight];
      if (option) choose(option);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close();
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          value={open ? query : selectedLabel}
          placeholder={open ? placeholder : (emptyLabel ?? placeholder)}
          onFocus={openList}
          onClick={() => !open && openList()}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
            if (!open) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:text-slate-500"
        />
        {value && !disabled && emptyLabel !== undefined ? (
          <button
            type="button"
            tabIndex={-1}
            title="Bỏ chọn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose({ value: "", label: "" })}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        ) : (
          <Icon name="chevron-right" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rotate-90 text-slate-400" />
        )}
      </div>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {loading && <li className="px-3 py-2 text-sm text-slate-400">Đang tải...</li>}
          {!loading && items.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">Không tìm thấy kết quả</li>}
          {items.map((option, index) => (
            <li
              key={option.value || "__empty"}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHighlight(index)}
              onClick={() => choose(option)}
              className={`cursor-pointer px-3 py-2 text-sm ${index === highlight ? "bg-brand-50" : ""} ${
                option.value === value ? "font-semibold text-brand-700" : "text-slate-800"
              }`}
            >
              <span className={option.value ? "" : "text-slate-500"}>{option.label}</span>
              {option.description && <span className="block truncate text-xs font-normal text-slate-500">{option.description}</span>}
            </li>
          ))}
          {!loading && results.length === MAX_RESULTS && (
            <li className="px-3 py-1.5 text-xs text-slate-400">Chỉ hiện {MAX_RESULTS} kết quả đầu — gõ thêm để thu hẹp.</li>
          )}
        </ul>
      )}
    </div>
  );
}
