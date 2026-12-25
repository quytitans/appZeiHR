import { Icon } from "@/components/ui/Icon";

/**
 * Nút mở / thu bộ lọc trên ĐIỆN THOẠI (ẩn từ sm trở lên). Đặt cạnh ô tìm kiếm; `count` = số bộ lọc đang bật để
 * người dùng biết danh sách đang bị lọc dù bộ lọc đang thu gọn. Khối lọc dùng `filterPanelClass(open)`.
 */
export function FilterButton({ open, count, onClick }: { open: boolean; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={count > 0 ? `Bộ lọc, đang lọc ${count} mục` : "Bộ lọc"}
      className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:hidden ${
        open || count > 0 ? "border-brand-300 bg-brand-50 text-brand-700" : "border-slate-300 bg-white text-slate-500"
      }`}
    >
      <Icon name="filter" className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -right-1.5 -top-1.5 min-w-[1.25rem] rounded-full bg-brand-700 px-1 text-center text-[11px] font-semibold leading-5 text-white">
          {count}
        </span>
      )}
    </button>
  );
}

/** Các ô lọc: điện thoại chỉ hiện khi mở, xếp 2 cột; từ sm trở lên nằm thẳng trong hàng như không có khung bọc */
export function filterPanelClass(open: boolean): string {
  return `${open ? "grid" : "hidden"} grid-cols-2 gap-2 sm:contents`;
}
