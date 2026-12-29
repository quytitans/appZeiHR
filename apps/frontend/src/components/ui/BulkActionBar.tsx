import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";

/** Thanh thao tác hàng loạt, hiện ngay trên bảng khi có dòng được tick. Nút đặt trong `children` (dùng BulkButton). */
export function BulkActionBar({
  count,
  noun,
  onClear,
  children,
}: {
  count: number;
  /** "câu hỏi", "kỳ", "đề"... */
  noun: string;
  onClear: () => void;
  children: ReactNode;
}) {
  if (!count) return null;
  return (
    <div
      role="region"
      aria-label="Thao tác với các dòng đã chọn"
      className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50/70 px-3 py-2 text-sm sm:px-4"
    >
      <span className="mr-1 font-medium text-brand-800">
        Đã chọn {count} {noun}
      </span>
      {children}
      <button
        type="button"
        onClick={onClear}
        className="ml-auto min-h-[2.5rem] rounded-lg px-2 text-xs font-medium text-slate-500 hover:bg-white hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-0 sm:py-1"
      >
        Bỏ chọn
      </button>
    </div>
  );
}

/** Nút trong BulkActionBar: cao 40px trên điện thoại (vùng chạm), gọn lại từ sm */
export function BulkButton({
  icon,
  label,
  onClick,
  danger,
  disabled,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={onClick}
      disabled={disabled}
      className={`min-h-[2.5rem] !px-3 sm:min-h-0 sm:!py-1 ${
        danger ? "!border-red-200 !text-red-600 hover:!bg-red-50 focus-visible:!ring-red-500" : ""
      }`}
    >
      <Icon name={icon} className="h-4 w-4" />
      {label}
    </Button>
  );
}
