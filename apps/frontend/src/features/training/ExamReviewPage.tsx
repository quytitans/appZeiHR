import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { getMyExam, MY_EXAMS_KEY, MY_RESULTS_KEY, myExamKey, reviewMyExam } from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { Icon } from "@/components/ui/Icon";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { OutcomeBadge } from "@/features/training/components/OutcomeBadge";
import { ReviewWarningDialog } from "@/features/training/components/ReviewWarningDialog";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";
import { formatPercent, type ExamReview, type ReviewQuestion } from "@/types/exam";
import { optionLetter } from "@/types/training";

const FILTERS = {
  all: { label: "Tất cả", match: () => true },
  wrong: { label: "Câu sai", match: (q: ReviewQuestion) => !q.is_correct },
  right: { label: "Câu đúng", match: (q: ReviewQuestion) => q.is_correct },
};
type Filter = keyof typeof FILTERS;

const chipClass = (active: boolean) =>
  `min-h-[2.5rem] shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
    active ? "bg-brand-700 text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200"
  }`;

/** Xem lại bài đã nộp kèm đáp án đúng. Mở thẳng bằng link mà đề còn thi lại được thì vẫn phải qua cảnh báo. */
export function ExamReviewPage() {
  const examId = Number(useParams().examId);
  const token = useAuthStore((state) => state.token);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmed, setConfirmed] = useState(!!(useLocation().state as { confirm?: boolean } | null)?.confirm);
  /** null = lần gần nhất */
  const [attemptNo, setAttemptNo] = useState<number | null>(null);

  const exam = useQuery({
    queryKey: myExamKey(examId),
    queryFn: () => getMyExam(examId),
    enabled: !!token && Number.isInteger(examId),
    gcTime: 0,
  });
  const mustConfirm = !!exam.data?.review_ends_retake && !confirmed;
  const canReview = !!exam.data?.result && !exam.data.in_progress && !mustConfirm;
  const review = useQuery({
    queryKey: ["my-exam-review", examId, attemptNo],
    queryFn: () => reviewMyExam(examId, attemptNo, confirmed),
    enabled: canReview,
    retry: false,
    staleTime: Infinity,
    placeholderData: (previous) => previous,
  });

  // Vừa mất quyền thi lại: các màn khác phải hiện đúng
  const loaded = !!review.data;
  useEffect(() => {
    if (!loaded) return;
    queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: MY_RESULTS_KEY });
  }, [loaded, queryClient]);

  const back = `/training/my-exams/${examId}`;
  if (!token) return <DocumentsLoginRequired icon="exam" message="Bạn cần đăng nhập để xem lại bài thi." />;
  if (exam.data && (exam.data.in_progress || !exam.data.result)) return <Navigate to={back} replace />;

  const error = exam.error ?? review.error;
  return (
    <PageShell>
      <div className="mx-auto max-w-3xl px-4 py-4 sm:px-6 sm:py-8">
        <Link
          to={back}
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          Kết quả
        </Link>
        {error && !review.data && (
          <p className="py-16 text-center text-sm text-red-600">
            {getErrorDetail(error) ?? "Không tải được bài thi. Vui lòng tải lại trang."}
          </p>
        )}
        {!error && !review.data && !mustConfirm && <p className="py-16 text-center text-sm text-slate-500">Đang tải...</p>}
        {review.data && <ReviewContent key={review.data.attempt_no} review={review.data} onAttempt={setAttemptNo} />}
      </div>
      {mustConfirm && (
        <ReviewWarningDialog onConfirm={() => setConfirmed(true)} onCancel={() => navigate(back, { replace: true })} />
      )}
    </PageShell>
  );
}

function ReviewContent({ review, onAttempt }: { review: ExamReview; onAttempt: (attemptNo: number) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const { exam, result, questions, attempts, attempt_no } = review;
  const numbered = questions.map((question, index) => ({ question, number: index + 1 }));
  const visible = numbered.filter(({ question }) => FILTERS[filter].match(question));
  /** Mỗi lượt có thể nhận 1 đề khác trong kỳ */
  const examCode = attempts.find((a) => a.attempt_no === attempt_no)?.exam_code;

  return (
    <>
      <h1 className="mt-1 text-xl font-bold text-slate-900 [overflow-wrap:anywhere]">{exam.name}</h1>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        <OutcomeBadge passed={result.passed} />
        <strong className="tabular-nums text-slate-900">{formatPercent(result.percent)}</strong>
        <span>
          Đúng {result.correct_count}/{result.question_count} câu
        </span>
        {examCode && <span className="tabular-nums text-slate-500">Đề {examCode}</span>}
      </p>
      {result.end_reason === "stopped" && (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Bạn đã dừng thi nên bài được tính là giấy trắng, các câu đều không có đáp án của bạn.
        </p>
      )}

      {attempts.length > 1 && (
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label="Chọn lần thi">
          {attempts.map((attempt) => (
            <button
              key={attempt.attempt_no}
              type="button"
              aria-pressed={attempt.attempt_no === attempt_no}
              onClick={() => onAttempt(attempt.attempt_no)}
              disabled={attempt.result.passed === null}
              className={`${chipClass(attempt.attempt_no === attempt_no)} disabled:opacity-60`}
            >
              Lần {attempt.attempt_no} ·{" "}
              {attempt.result.passed === null ? "Chờ chấm" : formatPercent(attempt.result.percent)}
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1 sm:max-w-md">
        {(Object.keys(FILTERS) as Filter[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`min-h-[2.5rem] rounded-lg px-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              filter === key ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
            }`}
          >
            {FILTERS[key].label} <span className="tabular-nums">{questions.filter(FILTERS[key].match).length}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 && (
        <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
          {filter === "wrong" ? "Không có câu nào sai." : "Không có câu nào đúng."}
        </p>
      )}
      <ol className="space-y-3">
        {visible.map(({ question, number }) => (
          <QuestionReview key={question.id} question={question} number={number} />
        ))}
      </ol>
    </>
  );
}

function QuestionReview({ question, number }: { question: ReviewQuestion; number: number }) {
  const essay = question.type === "essay";
  const answered = essay ? !!question.essay_answer : question.options.some((o) => o.chosen);
  return (
    <li
      className={`rounded-2xl border border-l-4 border-slate-200 bg-white p-4 shadow-sm ${
        question.is_correct ? "border-l-emerald-500" : "border-l-red-500"
      }`}
    >
      <p className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-brand-700">
          Câu {number}
          {essay && <span className="font-normal text-slate-500"> · Tự luận</span>}
          {question.type === "multiple" && <span className="font-normal text-slate-500"> · Nhiều đáp án</span>}
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 font-semibold ${question.is_correct ? "text-emerald-700" : "text-red-600"}`}
        >
          <Icon name={question.is_correct ? "check" : "close"} className="h-4 w-4" strokeWidth={2.5} />
          {question.is_correct ? (essay ? "Đạt" : "Đúng") : answered ? (essay ? "Không đạt" : "Sai") : "Không trả lời"}
        </span>
      </p>
      <p className="mt-1.5 whitespace-pre-line text-base font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]">
        {question.content}
      </p>
      {essay && (
        <div className="mt-3 space-y-2 text-sm">
          <div
            className={`rounded-xl border px-3 py-2.5 ${
              question.is_correct ? "border-emerald-300 bg-emerald-50" : "border-red-300 bg-red-50"
            }`}
          >
            <p className={`text-xs font-semibold ${question.is_correct ? "text-emerald-700" : "text-red-700"}`}>
              Câu trả lời của bạn
            </p>
            <p className="mt-0.5 whitespace-pre-line text-slate-800 [overflow-wrap:anywhere]">
              {question.essay_answer ?? "(bỏ trống)"}
            </p>
          </div>
          {question.sample_answer && (
            <div className="rounded-xl border border-slate-200 px-3 py-2.5">
              <p className="text-xs font-semibold text-slate-500">Gợi ý đáp án</p>
              <p className="mt-0.5 whitespace-pre-line text-slate-800 [overflow-wrap:anywhere]">{question.sample_answer}</p>
            </div>
          )}
        </div>
      )}
      <ul className="mt-3 space-y-2 empty:hidden">
        {question.options.map((option, index) => {
          const wrong = option.chosen && !option.is_correct;
          const note = option.chosen ? (wrong ? "Bạn chọn, sai" : "Bạn chọn, đúng") : option.is_correct ? "Đáp án đúng" : null;
          return (
            <li
              key={index}
              className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${
                option.is_correct
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : wrong
                    ? "border-red-300 bg-red-50 text-red-800"
                    : "border-slate-200 text-slate-600"
              }`}
            >
              <span className="w-4 shrink-0 text-center font-bold">{optionLetter(index)}</span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {option.content}
                {note && (
                  <span className={`mt-0.5 block text-xs font-semibold ${wrong ? "text-red-700" : "text-emerald-700"}`}>
                    {note}
                  </span>
                )}
              </span>
              {(option.is_correct || wrong) && (
                <Icon name={wrong ? "close" : "check"} className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.5} />
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}
