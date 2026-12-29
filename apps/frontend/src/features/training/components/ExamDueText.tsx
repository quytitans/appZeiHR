import { formatViDate } from "@/components/ui/DateInput";
import type { SurveySummary } from "@/types/exam";

/** "Hạn 31/12/2026", quá hạn thì tô đỏ */
export function ExamDueText({ exam }: { exam: Pick<SurveySummary, "due_date" | "is_overdue"> }) {
  if (!exam.due_date) return <span className="text-amber-700">Chưa đặt hạn</span>;
  const date = formatViDate(exam.due_date);
  return exam.is_overdue ? <span className="font-medium text-red-600">Quá hạn {date}</span> : <>Hạn {date}</>;
}
