import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateTime } from "@/features/documents/format";
import { OutcomeBadge } from "@/features/training/components/OutcomeBadge";
import { formatDuration, formatPercent, formatPoints, type Attempt, type AttemptEnd, type AttemptResult } from "@/types/exam";

const END_LABELS: Record<AttemptEnd, string> = {
  submitted: "Nộp bài",
  stopped: "Dừng thi (giấy trắng)",
  timed_out: "Hết giờ, tự nộp",
};

/** Lượt được tính kết quả = lượt có đúng kết quả chính thức (backend chọn lượt % cao nhất) */
export function findBestAttempt<T extends Attempt>(attempts: T[], result: AttemptResult | null): T | undefined {
  if (!result) return undefined;
  return attempts.find((a) => a.result.submitted_at === result.submitted_at && a.result.score === result.score);
}

/** Lịch sử mọi lượt thi của 1 người trong 1 kỳ, mới nhất trước. Dùng cho cả người thi và người quản lý
 *  (người quản lý thấy thêm số lần rời màn hình). */
export function AttemptHistoryModal({
  title,
  subtitle,
  attempts,
  result,
  onClose,
}: {
  title: string;
  subtitle?: string;
  attempts: (Attempt & { leave_count?: number })[];
  /** Kết quả chính thức, để đánh dấu lượt được tính */
  result: AttemptResult | null;
  onClose: () => void;
}) {
  const best = findBestAttempt(attempts, result);
  return (
    <Modal title={title} onClose={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <p className="text-sm text-slate-600">
        {subtitle && <span className="font-medium text-slate-800 [overflow-wrap:anywhere]">{subtitle} · </span>}
        {attempts.length} lần thi
        {best?.result.passed === null ? (
          <>
            , <strong className="text-slate-900">lần {best.attempt_no}</strong> đang chờ chấm tự luận
          </>
        ) : best && (
          <>
            , kết quả ghi nhận là <strong className="text-slate-900">lần {best.attempt_no}</strong> (tốt nhất,{" "}
            {formatPercent(best.result.percent)})
          </>
        )}
        .
      </p>
      <ol className="mt-3 space-y-2">
        {[...attempts].reverse().map((attempt) => {
          const r = attempt.result;
          const isBest = attempt === best;
          return (
            <li
              key={attempt.attempt_no}
              className={`rounded-xl border px-3 py-2.5 ${isBest ? "border-brand-300 bg-brand-50/60" : "border-slate-200"}`}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">Lần {attempt.attempt_no}</span>
                {isBest && r.passed !== null && (
                  <span className="rounded-full bg-brand-700 px-2 py-0.5 text-xs font-medium text-white">Được tính</span>
                )}
                <span className="ml-auto text-base font-bold tabular-nums text-slate-900">
                  {r.passed !== null && formatPercent(r.percent)}
                </span>
                <OutcomeBadge passed={r.passed} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {formatDateTime(r.submitted_at)} · Đề <span className="tabular-nums">{attempt.exam_code}</span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {r.passed === null
                  ? `Còn ${r.ungraded_count} câu tự luận chờ chấm`
                  : `Đúng ${r.correct_count}/${r.question_count} câu · ${formatPoints(r.score)}/${formatPoints(r.total_points)} điểm`}{" "}
                · {formatDuration(r.seconds_used)} · {END_LABELS[r.end_reason]}
              </p>
              {!!attempt.leave_count && (
                <p className="mt-0.5 text-xs text-amber-700" title="Chỉ để tham khảo, không ảnh hưởng kết quả">
                  Rời màn hình {attempt.leave_count} lần
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
