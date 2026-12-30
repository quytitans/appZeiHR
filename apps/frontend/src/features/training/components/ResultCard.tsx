import { useRef, type ReactNode } from "react";

import { Icon } from "@/components/ui/Icon";

/**
 * Khung thẻ của Kết quả đánh giá, dùng chung cho Theo kỳ khảo sát và Theo nhân sự.
 *   Mỗi thẻ mở đầu bằng 1 dải tiêu đề màu phẳng (`resultStripClass`), thông tin bên dưới nền trắng.
 *   Đang mở: dải tiêu đề chuyển navy, viền navy bao hết danh sách, dải chân báo hết thẻ - danh sách dài cả trăm
 *   người vẫn thấy rõ thẻ bắt đầu và kết thúc ở đâu.
 */

/** Dải tiêu đề của thẻ; chừa lề trái cho ô tick (đặt đè lên, xem `resultCheckClass`) */
export function resultStripClass(open: boolean, selected: boolean) {
  const tone = open
    ? "bg-brand-700 text-white"
    : selected
      ? "bg-brand-200 text-brand-900"
      : "bg-brand-100 text-brand-900 group-hover:bg-brand-200";
  return `flex min-h-[3.25rem] items-center gap-3 py-2 pl-11 transition-colors ${tone}`;
}

/** Ô tick nằm ngoài nút mở thẻ (không lồng phần tử tương tác), đè lên đầu dải tiêu đề */
export const resultCheckClass = "absolute left-0 top-0 z-10 flex h-[3.25rem] pl-1 pr-2 [&>label]:items-center";

export function ResultCard({
  open,
  selected,
  alert = false,
  header,
  children,
  endLabel,
  onCollapse,
}: {
  open: boolean;
  selected: boolean;
  /** Có việc cần làm (chờ chấm): viền vàng khi đang đóng */
  alert?: boolean;
  header: ReactNode;
  /** Danh sách bên trong, chỉ hiện khi mở */
  children: ReactNode;
  /** Chữ ở dải chân, vd "Hết kỳ KS0011" */
  endLabel: string;
  onCollapse: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const frame = open
    ? "border-brand-700 shadow-lg shadow-brand-700/15 ring-1 ring-brand-700"
    : selected
      ? "border-brand-500 shadow-sm ring-1 ring-brand-500"
      : alert
        ? "border-amber-400 shadow-sm ring-1 ring-amber-400"
        : "border-brand-200 shadow-sm hover:shadow-md";
  return (
    <li ref={ref} className={`scroll-mt-20 overflow-hidden rounded-2xl border bg-white transition-shadow ${frame}`}>
      <div className="group relative">{header}</div>
      {open && (
        <>
          <div className="border-t border-brand-100 bg-brand-50 p-1.5 sm:p-3">
            <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-brand-200">{children}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              onCollapse();
              // Danh sách dài: thu lại thì đưa về đúng thẻ vừa xem
              requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "nearest" }));
            }}
            className="flex min-h-[2.75rem] w-full items-center justify-between gap-3 bg-brand-700 px-4 text-left text-xs text-brand-100 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{endLabel}</span>
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-white">
              Thu gọn
              <Icon name="chevron-right" className="h-4 w-4 -rotate-90" />
            </span>
          </button>
        </>
      )}
    </li>
  );
}
