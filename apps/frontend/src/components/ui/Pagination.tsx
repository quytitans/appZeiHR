import { Icon } from "@/components/ui/Icon";

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  /** Bỏ trống = cố định số dòng mỗi trang, không hiện ô chọn */
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-3 py-3 sm:px-4">
      <div className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-500">
        <span>
          {from}-{to} / {total}
        </span>
        {onPageSizeChange && (
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          aria-label="Số dòng mỗi trang"
          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        )}
        {/* Để ngoài ô chọn: điện thoại hẹp thì bỏ chữ này để số trang không xuống dòng */}
        {onPageSizeChange && <span className="max-sm:hidden">/ trang</span>}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="flex h-10 w-10 items-center sm:h-8 sm:w-8 justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Trang trước"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
        </button>
        <span className="min-w-[2.5rem] text-center text-sm text-slate-600 sm:min-w-[5.5rem]">
          <span className="max-sm:sr-only">Trang </span>
          {page}/{totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="flex h-10 w-10 items-center sm:h-8 sm:w-8 justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Trang sau"
        >
          <Icon name="chevron-right" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
