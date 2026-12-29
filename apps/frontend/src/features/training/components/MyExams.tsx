import { Link } from "react-router-dom";

import { Icon } from "@/components/ui/Icon";
import { ExamDueText } from "@/features/training/components/ExamDueText";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import type { MyExam } from "@/types/exam";

/** Bài còn phải làm: chưa thi lần nào hoặc đang làm dở. Đã có kết quả thì nằm ở MyHistory */
export const isTodo = (exam: MyExam) => exam.in_progress || !exam.result;
const isClosed = (exam: MyExam) => (exam.is_overdue || exam.is_closed) && !exam.in_progress;

/** Làm dở trước, rồi hạn gần nhất, không hạn, cuối cùng là quá hạn / đang khóa */
const order = (exam: MyExam) => `${exam.in_progress ? 0 : isClosed(exam) ? 2 : 1}${exam.due_date ?? "9999"}`;

/** Các bài cần làm của tài khoản hiện tại, bấm cả thẻ để làm bài / làm tiếp */
export function MyExams({ exams }: { exams: MyExam[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {[...exams].sort((a, b) => order(a).localeCompare(order(b))).map((exam) => {
        const closed = isClosed(exam);
        const body = (
          <>
            <span className="flex gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Icon name="exam" className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{exam.name}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <ExamKindBadge kind={exam.kind} />
                  {exam.category && <span className="min-w-0 [overflow-wrap:anywhere]">{exam.category.name}</span>}
                </span>
                <span className="mt-1.5 block text-sm text-slate-600">
                  {exam.question_count} câu{exam.essay_count > 0 && ` (${exam.essay_count} tự luận)`} · {exam.duration_minutes} phút · Đạt từ {exam.pass_percent}%
                </span>
                {!closed && exam.due_date && (
                  <span className="mt-0.5 block text-sm text-slate-600">
                    <ExamDueText exam={exam} />
                  </span>
                )}
              </span>
            </span>
            <span className="mt-auto block pt-3">
              {closed ? (
                <span
                  className={`flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg text-sm font-medium ${
                    exam.is_overdue ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  <Icon name="lock" className="h-4 w-4" />
                  {exam.is_overdue ? "Kỳ thi đã quá hạn" : "Kỳ thi đang khóa"}
                </span>
              ) : (
                <span
                  className={`flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg text-sm font-medium ${
                    exam.in_progress ? "bg-amber-100 text-amber-800" : "bg-brand-700 text-white"
                  }`}
                >
                  {exam.in_progress ? "Đang tính giờ, làm tiếp" : "Làm bài"}
                  <Icon name="arrow-right" className="h-4 w-4" />
                </span>
              )}
            </span>
          </>
        );
        return (
          <li key={exam.id}>
            {closed ? (
              <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-slate-50 p-4">{body}</div>
            ) : (
              <Link
                to={`/training/my-exams/${exam.id}`}
                className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
