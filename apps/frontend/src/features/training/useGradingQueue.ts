import { useQuery } from "@tanstack/react-query";

import { getGradingQueue, GRADING_QUEUE_KEY } from "@/api/exams";

/** Các kỳ còn bài tự luận chờ chấm: để tô vàng thẻ Kết quả đánh giá ở trang Đào tạo nội bộ. Trong trang Kết quả đánh
 *  giá chỉ nhắc trên thẻ từng kỳ, không có khung nhắc chung (user chốt). */
export const useGradingQueue = (enabled = true) =>
  useQuery({ queryKey: GRADING_QUEUE_KEY, queryFn: getGradingQueue, enabled, staleTime: 0 });
