import { useEffect, useRef } from "react";

/** Ô tick chọn dòng trong bảng (dùng chung cho chọn nhiều để thao tác hàng loạt) */
export const checkboxClass =
  "h-4 w-4 cursor-pointer rounded border-slate-300 text-brand-700 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40";

/** Ô chọn tất cả ở đầu bảng; hiện gạch ngang khi mới chọn 1 phần */
export function SelectAllCheckbox({
  checked,
  indeterminate,
  disabled,
  onChange,
  label = "Chọn tất cả",
}: {
  checked: boolean;
  indeterminate: boolean;
  disabled?: boolean;
  onChange: () => void;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      aria-label={label}
      className={checkboxClass}
    />
  );
}
