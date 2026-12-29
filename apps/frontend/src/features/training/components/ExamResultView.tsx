import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { AttemptHistoryModal, findBestAttempt } from "@/features/training/components/AttemptHistoryModal";
import { ReviewWarningDialog } from "@/features/training/components/ReviewWarningDialog";
import { useStartExam } from "@/features/training/useStartExam";
import { useAuthStore } from "@/store/authStore";
import { formatDuration, formatPercent, formatPoints, type AttemptResult, type MyExamDetail } from "@/types/exam";

const CONFETTI_COLORS = ["#fde68a", "#ffffff", "#a7f3d0", "#fbbf24", "#6ee7b7"];
// Vị trí cố định, rải đều theo bước nguyên tố: không nhảy khi vẽ lại
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 100) / 60,
  duration: 2.6 + ((i * 29) % 20) / 10,
  drift: ((i * 41) % 120) - 60,
  size: 6 + (i % 4) * 2,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
}));

function Confetti() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="absolute -top-4 animate-[confettiFall_3s_ease-in_both] rounded-[2px]"
          style={
            {
              left: `${c.left}%`,
              width: c.size,
              height: c.size * 1.6,
              backgroundColor: c.color,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              "--drift": `${c.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Vòng tròn %, có vạch ở mức cần đạt */
function PercentRing({ result }: { result: AttemptResult }) {
  const angle = (result.pass_percent / 100) * 360;
  return (
    <div className="relative mx-auto h-44 w-44">
      <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
        <g transform="rotate(-90 60 60)" fill="none" strokeWidth={10}>
          <circle cx={60} cy={60} r={52} className={result.passed ? "stroke-emerald-100" : "stroke-red-100"} />
          {result.percent > 0 && (
            <circle
              cx={60}
              cy={60}
              r={52}
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1 - result.percent / 100}
              strokeLinecap="round"
              className={`animate-[ringFill_900ms_ease-out] ${result.passed ? "stroke-emerald-500" : "stroke-red-500"}`}
            />
          )}
          <path d="M104 60h16" strokeWidth={2.5} className="stroke-slate-500" transform={`rotate(${angle} 60 60)`} />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <strong className={`text-4xl font-extrabold tabular-nums ${result.passed ? "text-emerald-700" : "text-red-600"}`}>
          {formatPercent(result.percent)}
        </strong>
        <span className="mt-0.5 text-xs text-slate-500">cần đạt {result.pass_percent}%</span>
      </div>
    </div>
  );
}

const END_NOTES: Record<AttemptResult["end_reason"], string | null> = {
  submitted: null,
  stopped: "Bạn đã dừng thi nên bài được tính là giấy trắng.",
  timed_out: "Hết giờ, bài được nộp tự động.",
};

/** Kết quả của chính người thi. Thi nhiều lần thì phần lớn trên cùng là lần điểm cao nhất. Đạt: nền xanh lá + pháo giấy (user chốt, ngoại lệ của bảng màu thương hiệu). */
export function ExamResultView({ exam, result }: { exam: MyExamDetail; result: AttemptResult }) {
  const navigate = useNavigate();
  const start = useStartExam(exam.id);
  const [dialog, setDialog] = useState<"retake" | "review" | "history" | null>(null);
  const user = useAuthStore((state) => state.user);
  /** Còn câu tự luận chờ chấm: chưa có kết quả cuối, chưa xem lại bài được */
  const waiting = result.passed === null;
  const passed = result.passed === true;
  const endNote = END_NOTES[result.end_reason];
  const { attempts } = exam;
  const best = findBestAttempt(attempts, result);
  const last = attempts[attempts.length - 1];
  const canReview = attempts.some((a) => a.result.passed !== null);
  const review = (confirm: boolean) => navigate(`/training/my-exams/${exam.id}/review`, { state: { confirm } });
  const mainButton = `mt-3 flex min-h-[3rem] w-full items-center justify-center gap-2 rounded-xl text-base font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
    passed ? "focus-visible:ring-emerald-500" : "focus-visible:ring-brand-500"
  }`;
  const solid = passed ? "bg-emerald-700 text-white hover:bg-emerald-800" : "bg-brand-700 text-white hover:bg-brand-800";
  const outline = passed
    ? "border border-emerald-200 text-emerald-800 hover:bg-emerald-50"
    : "border border-brand-200 text-brand-700 hover:bg-brand-50";
  const facts = waiting
    ? [
        {
          label: "Trắc nghiệm đúng",
          value:
            result.question_count > result.essay_count
              ? `${result.correct_count}/${result.question_count - result.essay_count}`
              : "—",
        },
        { label: "Tự luận chờ chấm", value: `${result.ungraded_count} câu` },
        { label: "Thời gian", value: formatDuration(result.seconds_used) },
      ]
    : [
    { label: "Câu đúng", value: `${result.correct_count}/${result.question_count}` },
    { label: "Điểm", value: `${formatPoints(result.score)}/${formatPoints(result.total_points)}` },
    { label: "Thời gian", value: formatDuration(result.seconds_used) },
  ];

  return (
    <div
      className={`flex min-h-screen flex-col items-center justify-center px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 ${
        passed ? "bg-gradient-to-b from-emerald-500 via-emerald-600 to-emerald-800" : "bg-brand-50"
      }`}
    >
      {passed && <Confetti />}
      <main className="relative w-full max-w-md">
        <div className="mb-5 text-center">
          <span
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
              passed
                ? "bg-amber-300 text-emerald-900 shadow-lg ring-8 ring-white/20 animate-[popIn_400ms_ease-out]"
                : waiting
                  ? "bg-amber-100 text-amber-700"
                  : "bg-red-100 text-red-600"
            }`}
          >
            <Icon name={passed ? "trophy" : waiting ? "edit" : "exam"} className="h-8 w-8" />
          </span>
          <h1 className={`mt-5 text-2xl font-extrabold ${passed ? "text-white" : "text-slate-900"}`}>
            {passed ? "Chúc mừng, bạn đã đạt!" : waiting ? "Đã nộp bài, đang chờ chấm" : "Bài thi không đạt"}
          </h1>
          <p className={`mt-1 text-sm [overflow-wrap:anywhere] ${passed ? "text-emerald-50" : "text-slate-600"}`}>
            {user?.employee?.full_name && <span className="font-semibold">{user.employee.full_name} · </span>}
            {exam.name}
          </p>
        </div>

        <section
          className={`rounded-3xl bg-white p-6 ${passed ? "shadow-2xl shadow-emerald-950/30" : "border border-slate-200 shadow-sm"}`}
        >
          {waiting ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-center text-sm text-amber-800">
              Phần tự luận do người quản lý chấm. Kết quả hiện ở đây sau khi chấm xong, cần đạt {result.pass_percent}%.
            </p>
          ) : (
            <PercentRing result={result} />
          )}
          {endNote && <p className="mt-4 text-center text-sm text-slate-600">{endNote}</p>}
          <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
            {facts.map((fact) => (
              <div
                key={fact.label}
                className={`flex flex-col-reverse justify-end rounded-xl px-1.5 py-3 ${passed ? "bg-emerald-50" : "bg-slate-50"}`}
              >
                <dt className="text-xs text-slate-500">{fact.label}</dt>
                <dd className="flex flex-1 items-center justify-center text-sm font-bold tabular-nums text-slate-900">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
          {attempts.length > 1 && (
            <div className="mt-5">
              <h2 className="text-sm font-semibold text-slate-900">{attempts.length} lần thi, lấy kết quả cao nhất</h2>
              {best && !waiting && last.result.passed !== null && last.attempt_no !== best.attempt_no && (
                <p className="mt-1 text-sm text-slate-600">
                  Lần {last.attempt_no} vừa rồi được {formatPercent(last.result.percent)}, kết quả vẫn tính theo lần{" "}
                  {best.attempt_no}.
                </p>
              )}
              {!waiting && last.result.passed === null && (
                <p className="mt-1 text-sm text-slate-600">Lần {last.attempt_no} đang chờ chấm tự luận.</p>
              )}
              <button
                type="button"
                onClick={() => setDialog("history")}
                className="mt-2 flex min-h-[2.75rem] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <Icon name="history" className="h-4 w-4" />
                Xem lịch sử {attempts.length} lần thi
              </button>
            </div>
          )}

          <div className="mt-6">
            {exam.can_retake && (
              <button type="button" onClick={() => setDialog("retake")} className={`${mainButton} ${solid}`}>
                <Icon name="refresh" className="h-5 w-5" />
                Thi lại
              </button>
            )}
            {canReview && (
            <button
              type="button"
              onClick={() => (exam.review_ends_retake ? setDialog("review") : review(false))}
              className={`${mainButton} ${exam.can_retake ? outline : solid}`}
            >
              <Icon name="eye" className="h-5 w-5" />
              Xem lại bài
            </button>
            )}
            {exam.is_closed && exam.review_ends_retake && (
              <p className="mt-2 text-center text-xs text-slate-500">Kỳ thi đang khóa nên chưa thi lại được.</p>
            )}
            {exam.allow_retake && exam.reviewed && !exam.is_overdue && (
              <p className="mt-2 text-center text-xs text-slate-500">Bạn đã xem lại bài nên không thi lại được nữa.</p>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center text-sm font-medium text-slate-600">
            <Link
              to="/training"
              className="flex min-h-[2.75rem] items-center justify-center rounded-xl hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Về Đào tạo nội bộ
            </Link>
            <Link
              to="/training/results"
              className="flex min-h-[2.75rem] items-center justify-center rounded-xl hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Các bài đã thi
            </Link>
          </div>
        </section>
      </main>
      {dialog === "history" && (
        <AttemptHistoryModal
          title="Lịch sử thi"
          subtitle={exam.name}
          attempts={attempts}
          result={result}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "retake" && (
        <ConfirmDialog
          icon="refresh"
          title={`Thi lại lần ${exam.attempt_count + 1}?`}
          message={`Bấm là tính giờ ngay, ${exam.duration_minutes} phút. Câu hỏi và đáp án được xáo lại, kết quả lấy lần cao nhất.`}
          confirmLabel="Thi lại"
          cancelLabel="Để sau"
          loading={start.isPending}
          onConfirm={() => start.mutate(undefined, { onError: () => setDialog(null) })}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog === "review" && <ReviewWarningDialog onConfirm={() => review(true)} onCancel={() => setDialog(null)} />}
    </div>
  );
}
