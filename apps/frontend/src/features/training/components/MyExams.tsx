import { Link } from "react-router-dom";

import { Icon } from "@/components/ui/Icon";
import { ExamDueText } from "@/features/training/components/ExamDueText";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { OutcomeBadge } from "@/features/training/components/OutcomeBadge";
import { formatPercent, type MyExam } from "@/types/exam";

/** Kỳ khảo sát được giao cho tài khoản hiện tại, bấm cả thẻ để làm bài / làm tiếp / xem kết quả */
export function MyExams({ exams }: { exams: MyExam[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {exams.map((exam) => {
        const closed = exam.is_overdue && !exam.in_progress && !exam.result;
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
                  {exam.question_count} câu · {exam.duration_minutes} phút · Đạt từ {exam.pass_percent}%
                </span>
                {!closed && exam.due_date && (
                  <span className="mt-0.5 block text-sm text-slate-600">
                    <ExamDueText exam={exam} />
                  </span>
                )}
              </span>
            </span>
            <span className="mt-auto block pt-3">
              {exam.result && !exam.in_progress ? (
                <span className="flex min-h-[2.5rem] items-center gap-2 text-sm">
                  <OutcomeBadge passed={exam.result.passed} />
                  <strong className="tabular-nums text-slate-900">{formatPercent(exam.result.percent)}</strong>
                  <span className="ml-auto text-right font-medium text-brand-700">
                    {exam.can_retake ? "Xem, thi lại" : "Xem kết quả"}
                  </span>
                </span>
              ) : closed ? (
                <span className="flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg bg-red-100 text-sm font-medium text-red-700">
                  <Icon name="lock" className="h-4 w-4" />
                  Kỳ thi đã quá hạn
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
