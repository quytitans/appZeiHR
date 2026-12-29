import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { essaysKey, EXAM_RESULTS_KEY, getEssays, gradeEssay, MY_EXAMS_KEY, MY_RESULTS_KEY } from "@/api/exams";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime } from "@/features/documents/format";
import { OutcomeBadge } from "@/features/training/components/OutcomeBadge";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { formatPercent, formatPoints, type EssayAttempt, type EssayItem } from "@/types/exam";

/** Câu tự luận + câu trả lời của 1 người trong 1 kỳ, chấm từng câu Đạt / Không đạt. Bấm là lưu ngay, chấm lại được. */
export function EssayGradingPanel({ surveyId, userId, name }: { surveyId: number; userId: number; name: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: essaysKey(surveyId, userId),
    queryFn: () => getEssays(surveyId, userId),
    staleTime: 0,
  });
  if (!data) {
    return (
      <p className={`px-4 py-6 text-center text-sm ${isLoading ? "text-slate-500" : "text-red-600"}`}>
        {isLoading ? "Đang tải bài làm..." : (getErrorDetail(error) ?? "Không tải được bài làm. Vui lòng thử lại.")}
      </p>
    );
  }
  return (
    <div className="space-y-4 border-t border-slate-200 bg-slate-50 px-3 py-4 sm:px-4">
      {data.map((attempt) => (
        <AttemptEssays
          key={attempt.attempt_id}
          attempt={attempt}
          surveyId={surveyId}
          userId={userId}
          name={name}
          showNo={data.length > 1}
        />
      ))}
    </div>
  );
}

function AttemptEssays({
  attempt,
  surveyId,
  userId,
  name,
  showNo,
}: {
  attempt: EssayAttempt;
  surveyId: number;
  userId: number;
  name: string;
  showNo: boolean;
}) {
  const queryClient = useQueryClient();
  const { result } = attempt;
  const mutation = useMutation({
    mutationFn: (grade: { questionId: number; passed: boolean }) =>
      gradeEssay(surveyId, attempt.attempt_id, grade.questionId, grade.passed),
    onSuccess: (saved) => {
      queryClient.setQueryData<EssayAttempt[]>(essaysKey(surveyId, userId), (old) =>
        old?.map((a) => (a.attempt_id === saved.attempt_id ? saved : a)),
      );
      for (const queryKey of [EXAM_RESULTS_KEY, MY_EXAMS_KEY, MY_RESULTS_KEY]) queryClient.invalidateQueries({ queryKey });
      if (saved.result.passed !== null && result.passed !== saved.result.passed) {
        toast.success(
          `Đã chấm xong ${name}: ${saved.result.passed ? "Đạt" : "Không đạt"}, ${formatPercent(saved.result.percent)}`,
        );
      }
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: essaysKey(surveyId, userId) });
      toast.error(getErrorDetail(err) ?? "Chưa lưu được kết quả chấm. Vui lòng bấm lại.");
    },
  });
  const choices = result.question_count - result.essay_count;
  const essayPassed = attempt.essays.filter((e) => e.passed).length;

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        {showNo && <strong className="text-slate-900">Lần {attempt.attempt_no}</strong>}
        <OutcomeBadge passed={result.passed} />
        {result.passed === null ? (
          <span>
            Còn <strong className="text-slate-900">{result.ungraded_count}</strong> câu chờ chấm
          </span>
        ) : (
          <span>
            <strong className="text-slate-900">{formatPercent(result.percent)}</strong>, cần {result.pass_percent}%
          </span>
        )}
        {choices > 0 && (
          <span>
            Trắc nghiệm đúng {result.correct_count - essayPassed}/{choices}
          </span>
        )}
        <span className="text-xs text-slate-500">
          Đề {attempt.exam_code} · nộp {formatDateTime(result.submitted_at)}
          {attempt.graded_by_name && attempt.graded_at &&
            ` · ${attempt.graded_by_name} chấm ${formatDateTime(attempt.graded_at)}`}
        </span>
      </div>
      {result.end_reason === "stopped" && (
        <p className="mb-2 rounded-lg bg-white px-3 py-2 text-sm text-slate-600 ring-1 ring-inset ring-slate-200">
          Người thi bấm dừng thi nên bài tính là giấy trắng, không phải chấm.
        </p>
      )}
      <ol className="space-y-3">
        {attempt.essays.map((essay, index) => (
          <EssayCard
            key={essay.question_id}
            essay={essay}
            number={index + 1}
            saving={mutation.isPending ? mutation.variables : undefined}
            onGrade={(passed) => mutation.mutate({ questionId: essay.question_id, passed })}
          />
        ))}
      </ol>
    </section>
  );
}

function EssayCard({
  essay,
  number,
  saving,
  onGrade,
}: {
  essay: EssayItem;
  number: number;
  saving?: { questionId: number; passed: boolean };
  onGrade: (passed: boolean) => void;
}) {
  const blank = essay.answer === null;
  const border = essay.passed === null ? "border-l-amber-400" : essay.passed ? "border-l-emerald-500" : "border-l-red-500";
  const button = (passed: boolean) => {
    const active = essay.passed === passed;
    const busy = saving?.questionId === essay.question_id && saving.passed === passed;
    const tone = passed
      ? active
        ? "border-emerald-600 bg-emerald-600 text-white"
        : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"
      : active
        ? "border-red-600 bg-red-600 text-white"
        : "border-red-300 bg-white text-red-700 hover:bg-red-50";
    return (
      <button
        type="button"
        aria-pressed={active}
        disabled={!!saving}
        onClick={() => !active && onGrade(passed)}
        className={`inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-wait sm:min-w-[8.5rem] ${tone} ${
          passed ? "focus-visible:ring-emerald-500" : "focus-visible:ring-red-500"
        }`}
      >
        <Icon
          name={busy ? "spinner" : passed ? "check" : "close"}
          className={`h-4 w-4 ${busy ? "animate-spin" : ""}`}
          strokeWidth={2.5}
        />
        {passed ? "Đạt" : "Không đạt"}
      </button>
    );
  };
  return (
    <li className={`rounded-xl border border-l-4 border-slate-200 bg-white p-3 sm:p-4 ${border}`}>
      <p className="text-xs font-medium text-brand-700">
        Câu tự luận {number}
        {essay.points !== null && <span className="font-normal text-slate-500"> · {formatPoints(essay.points)} điểm</span>}
      </p>
      <p className="mt-1 whitespace-pre-line text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{essay.content}</p>
      <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-inset ring-slate-200">
        <p className="text-xs font-medium text-slate-500">Câu trả lời</p>
        <p className={`mt-0.5 whitespace-pre-line [overflow-wrap:anywhere] ${blank ? "text-slate-400" : "text-slate-900"}`}>
          {essay.answer ?? "(bỏ trống)"}
        </p>
      </div>
      {essay.sample_answer && (
        <p className="mt-2 text-sm text-slate-600">
          <span className="font-medium text-brand-700">Gợi ý đáp án: </span>
          <span className="whitespace-pre-line [overflow-wrap:anywhere]">{essay.sample_answer}</span>
        </p>
      )}
      {blank ? (
        <p className="mt-3 text-sm font-medium text-red-600">Bỏ trống, tự tính Không đạt</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
          {button(true)}
          {button(false)}
        </div>
      )}
    </li>
  );
}
