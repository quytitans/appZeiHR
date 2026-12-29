import { useQuery } from "@tanstack/react-query";

import { getGradingQueue, GRADING_QUEUE_KEY } from "@/api/exams";
import { Icon } from "@/components/ui/Icon";
import type { GradingQueueItem } from "@/types/exam";

/** Kỳ còn bài tự luận chờ chấm (mọi thời gian, không theo bộ lọc) */
export const useGradingQueue = (enabled = true) =>
  useQuery({ queryKey: GRADING_QUEUE_KEY, queryFn: getGradingQueue, enabled, staleTime: 0 });

const itemClass =
  "flex min-h-[2.75rem] w-full items-center gap-3 rounded-xl bg-white px-3 py-2 text-left text-sm ring-1 ring-inset ring-amber-200 hover:bg-amber-100/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500";

/** Nhắc chấm tự luận, chỉ đặt ở trang Kết quả đánh giá (user chốt; ngoài trang Đào tạo nội bộ chỉ tô vàng thẻ Kết quả
 *  đánh giá). Không có bài nào chờ thì không hiện gì. onOpen: mở kỳ đó để chấm. */
export function GradingNotice({ onOpen }: { onOpen: (item: GradingQueueItem) => void }) {
  const { data } = useGradingQueue();
  if (!data?.length) return null;
  const people = data.reduce((sum, item) => sum + item.people, 0);
  return (
    <section
      role="status"
      className="mb-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-3 shadow-sm sm:p-4"
      aria-label="Bài tự luận chờ chấm"
    >
      <h2 className="flex items-center gap-2 font-semibold text-amber-900">
        <Icon name="alert" className="h-5 w-5 shrink-0" />
        {people} bài tự luận đang chờ bạn chấm
      </h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {data.map((item) => (
          <li key={item.survey_id}>
            <button type="button" onClick={() => onOpen(item)} className={itemClass}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-slate-900 [overflow-wrap:anywhere]">{item.name}</span>
                <span className="text-xs tabular-nums text-slate-500">{item.code}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                {item.people} người
              </span>
              <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-amber-700" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
