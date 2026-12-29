import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { EXAM_RESULTS_KEY, getExamResults } from "@/api/exams";
import { getPracticeResults } from "@/api/practice";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime } from "@/features/documents/format";
import { AttemptHistoryModal, findBestAttempt } from "@/features/training/components/AttemptHistoryModal";
import { EssayGradingPanel } from "@/features/training/components/EssayGradingPanel";
import { OutcomeBadge, PercentBar } from "@/features/training/components/OutcomeBadge";
import { PracticeHistoryModal } from "@/features/training/components/PracticeHistoryModal";
import { getErrorDetail } from "@/lib/errors";
import {
  candidateName,
  EXAM_OUTCOME_LABELS,
  formatPercent,
  formatPoints,
  type ExamResultRow,
  type ResultPeopleFilters,
} from "@/types/exam";
import type { PracticeRow } from "@/types/practice";

const historyButton =
  "mt-0.5 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg text-xs font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-0";

function Avatar({ name, passed }: { name: string; passed?: boolean | null }) {
  const tone =
    passed === undefined
      ? "bg-slate-100 text-slate-500"
      : passed === null
        ? "bg-amber-100 text-amber-800"
        : passed
          ? "bg-emerald-100 text-emerald-800"
          : "bg-red-100 text-red-700";
  return (
    <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${tone}`}>
      {(name.split(/\s+/).pop() ?? name).charAt(0).toUpperCase()}
    </span>
  );
}

function FilterChips<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string; count: number; amber?: boolean }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto bg-brand-50/70 px-4 py-2">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={value === o.key}
          className={`min-h-[2.5rem] shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            value === o.key
              ? "bg-brand-700 text-white"
              : o.amber
                ? "bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300"
                : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200"
          }`}
        >
          {o.label} {o.count}
        </button>
      ))}
    </div>
  );
}

const PRACTICE_FILTERS = {
  all: { label: "Tất cả", match: () => true },
  passed: { label: "Đạt", match: (r: PracticeRow) => r.result.passed },
  failed: { label: "Không đạt", match: (r: PracticeRow) => !r.result.passed },
};
type PracticeFilter = keyof typeof PRACTICE_FILTERS;

/** Kỳ thực hành: mỗi người được chấm 1 dòng, lấy lần tốt nhất; nút lịch sử khi chấm nhiều lần */
export function PracticeResultRows({ surveyId, filters }: { surveyId: number; filters: ResultPeopleFilters }) {
  const [filter, setFilter] = useState<PracticeFilter>("all");
  const { data: rows, isLoading, error } = useQuery({
    queryKey: [...EXAM_RESULTS_KEY, "practice", surveyId, filters],
    queryFn: () => getPracticeResults(surveyId, filters),
    placeholderData: (previous) => previous,
  });
  if (!rows) return <RowsStatus loading={isLoading} error={error} />;
  const visible = rows.filter(PRACTICE_FILTERS[filter].match);
  return (
    <div className="border-t border-slate-200">
      <FilterChips
        value={filter}
        onChange={setFilter}
        options={(Object.keys(PRACTICE_FILTERS) as PracticeFilter[]).map((key) => ({
          key,
          label: PRACTICE_FILTERS[key].label,
          count: rows.filter(PRACTICE_FILTERS[key].match).length,
        }))}
      />
      {visible.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Chưa có ai được đánh giá.</p>}
      <ul className="divide-y divide-slate-100">
        {visible.map((row) => (
          <PracticeResultRow
            key={row.key}
            row={row}
            title={row.person_name}
            subtitle={
              ([row.position_title, row.department_name].filter(Boolean).join(" · ") || row.user?.username || "") +
              (row.user ? "" : " · Nhập tay")
            }
          />
        ))}
      </ul>
    </div>
  );
}

/** 1 dòng kết quả thực hành. title / subtitle: tên người (xem theo kỳ) hoặc tên kỳ (xem theo nhân sự) */
export function PracticeResultRow({ row, title, subtitle }: { row: PracticeRow; title: string; subtitle: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 sm:grid sm:grid-cols-2 sm:items-start sm:gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{title}</p>
          <p className="text-xs text-slate-500 [overflow-wrap:anywhere]">{subtitle}</p>
        </div>
        <div className="mt-1.5 min-w-0 sm:mt-0">
          <PercentBar percent={row.result.percent} passPercent={row.result.pass_percent} passed={row.result.passed} />
          <p className="mt-1 text-xs text-slate-500">
            {formatPoints(row.result.score)}/{formatPoints(row.result.total_points)} điểm ·{" "}
            {formatDateTime(row.result.created_at)}
            {row.result.evaluator_name && ` · ${row.result.evaluator_name} chấm`}
          </p>
          <button type="button" onClick={() => setOpen(true)} className={historyButton}>
            <Icon name="history" className="h-3.5 w-3.5" />
            {row.evaluations.length > 1
              ? `Lịch sử ${row.evaluations.length} lần đánh giá, tính lần tốt nhất`
              : "Xem chi tiết tiêu chí"}
          </button>
        </div>
      </div>
      <div className="flex w-24 shrink-0 flex-col items-end gap-1">
        <strong className={`text-base font-bold tabular-nums ${row.result.passed ? "text-emerald-700" : "text-red-600"}`}>
          {formatPercent(row.result.percent)}
        </strong>
        <OutcomeBadge passed={row.result.passed} />
      </div>
      {open && <PracticeHistoryModal row={row} onClose={() => setOpen(false)} />}
    </li>
  );
}

function RowsStatus({ loading, error }: { loading: boolean; error: unknown }) {
  return (
    <p className={`border-t border-slate-200 px-4 py-6 text-center text-sm ${loading ? "text-slate-500" : "text-red-600"}`}>
      {loading ? "Đang tải..." : (getErrorDetail(error) ?? "Không tải được chi tiết. Vui lòng thử lại.")}
    </p>
  );
}

const ROW_FILTERS = {
  all: { label: "Tất cả", match: () => true },
  to_grade: { label: "Chờ chấm", match: (r: ExamResultRow) => r.ungraded_count > 0 },
  passed: { label: "Đạt", match: (r: ExamResultRow) => r.result?.passed === true },
  failed: { label: "Không đạt", match: (r: ExamResultRow) => r.result?.passed === false },
  waiting: { label: "Chưa xong", match: (r: ExamResultRow) => !r.result },
};
type RowFilter = keyof typeof ROW_FILTERS;

/** Kỳ lý thuyết: mỗi người 1 dòng. Có câu tự luận thì bấm vào người để xem câu trả lời và chấm */
export function ExamResultRows({ examId, filters }: { examId: number; filters: ResultPeopleFilters }) {
  const [filter, setFilter] = useState<RowFilter>("all");
  const { data: rows, isLoading, error } = useQuery({
    queryKey: [...EXAM_RESULTS_KEY, examId, filters],
    queryFn: () => getExamResults(examId, filters),
    placeholderData: (previous) => previous,
  });
  // Giữ thứ tự lúc mở: chấm xong 1 người thì dòng đó không nhảy chỗ khi đang chấm dở danh sách
  const order = useRef(new Map<number, number>());

  if (!rows) return <RowsStatus loading={isLoading} error={error} />;
  for (const row of rows) if (!order.current.has(row.user.id)) order.current.set(row.user.id, order.current.size);
  const visible = rows
    .filter(ROW_FILTERS[filter].match)
    .sort((a, b) => order.current.get(a.user.id)! - order.current.get(b.user.id)!);
  const options = (Object.keys(ROW_FILTERS) as RowFilter[])
    .map((key) => ({
      key,
      label: ROW_FILTERS[key].label,
      count: rows.filter(ROW_FILTERS[key].match).length,
      amber: key === "to_grade",
    }))
    .filter((o) => o.key !== "to_grade" || o.count > 0 || filter === "to_grade");
  return (
    <div className="border-t border-slate-200">
      <FilterChips value={filter} onChange={setFilter} options={options} />
      {visible.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-slate-500">
          {filter === "to_grade" ? "Đã chấm xong, không còn bài nào chờ." : "Không có ai."}
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {visible.map((row) => (
          <TheoryResultRow
            key={row.user.id}
            row={row}
            surveyId={examId}
            title={candidateName(row.user)}
            subtitle={[row.user.position_title, row.user.department_name].filter(Boolean).join(" · ") || row.user.username}
            avatar
          />
        ))}
      </ul>
    </div>
  );
}

/** 1 dòng kết quả lý thuyết. title / subtitle: tên người (xem theo kỳ) hoặc tên kỳ (xem theo nhân sự) */
export function TheoryResultRow({
  row: { user, outcome, result, attempts, retaking, has_essay, ungraded_count },
  surveyId,
  title,
  subtitle,
  avatar = false,
}: {
  row: ExamResultRow;
  surveyId: number;
  title: string;
  subtitle: string;
  avatar?: boolean;
}) {
  const leaves = attempts.reduce((sum, a) => sum + a.leave_count, 0);
  /** Đề của lượt được tính kết quả (mỗi lượt có thể là 1 đề khác trong kỳ) */
  const bestCode = findBestAttempt(attempts, result)?.exam_code;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const pending = result?.passed === null;
  const background = !result ? "" : pending ? "bg-amber-50" : result.passed ? "bg-emerald-50/40" : "bg-red-50/40";
  return (
    <li>
      {/* Chạm chỗ nào trên dòng cũng mở; nút "Chấm ... câu" là bản dùng được bằng bàn phím */}
      <div
        onClick={has_essay ? () => setOpen((v) => !v) : undefined}
        className={`flex items-center gap-3 px-4 py-3 ${background} ${has_essay ? "cursor-pointer" : ""}`}
      >
        {avatar && <Avatar name={title} passed={result?.passed} />}
        <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{title}</p>
            <p className="text-xs text-slate-500 [overflow-wrap:anywhere]">{subtitle}</p>
          </div>
          {result && (
            <div className="mt-1.5 min-w-0 sm:mt-0">
              {result.passed !== null && (
                <PercentBar percent={result.percent} passPercent={result.pass_percent} passed={result.passed} />
              )}
              <p className="mt-1 text-xs text-slate-500">
                {result.end_reason === "stopped"
                  ? "Dừng thi"
                  : pending
                    ? "Đã nộp bài"
                    : `Đúng ${result.correct_count}/${result.question_count} câu`}
                {result.end_reason === "timed_out" && " · Hết giờ"}
                {bestCode && ` · Đề ${bestCode}`}
                {` · ${formatDateTime(result.submitted_at)}`}
              </p>
              {has_essay && (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen((v) => !v);
                  }}
                  className={`mr-3 mt-1 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-[2rem] ${
                    ungraded_count ? "bg-amber-200 px-3 text-amber-900 hover:bg-amber-300" : "text-brand-700 hover:underline"
                  }`}
                >
                  <Icon name={ungraded_count ? "edit" : "eye"} className="h-3.5 w-3.5" />
                  {open ? "Thu gọn" : ungraded_count ? `Chấm ${ungraded_count} câu tự luận` : "Xem bài tự luận"}
                </button>
              )}
              {attempts.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHistoryOpen(true);
                  }}
                  className={historyButton}
                >
                  <Icon name="history" className="h-3.5 w-3.5" />
                  Lịch sử {attempts.length} lần thi, tính lần tốt nhất
                </button>
              )}
              {retaking && <p className="mt-0.5 text-xs text-amber-700">Đang thi lại</p>}
              {leaves > 0 && (
                <p className="mt-0.5 text-xs text-amber-700" title="Chỉ để tham khảo, không ảnh hưởng kết quả">
                  Rời màn hình {leaves} lần
                </p>
              )}
            </div>
          )}
        </div>
        <div className="flex w-24 shrink-0 flex-col items-end gap-1">
          {result ? (
            <>
              {result.passed !== null && (
                <strong className={`text-base font-bold tabular-nums ${result.passed ? "text-emerald-700" : "text-red-600"}`}>
                  {formatPercent(result.percent)}
                </strong>
              )}
              <OutcomeBadge passed={result.passed} />
            </>
          ) : (
            <span
              className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                outcome === "in_progress" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
              }`}
            >
              {EXAM_OUTCOME_LABELS[outcome]}
            </span>
          )}
        </div>
      </div>
      {open && <EssayGradingPanel surveyId={surveyId} userId={user.id} name={candidateName(user)} />}
      {historyOpen && (
        <AttemptHistoryModal
          title={`Lịch sử thi: ${candidateName(user)}`}
          subtitle={subtitle}
          attempts={attempts}
          result={result}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </li>
  );
}
