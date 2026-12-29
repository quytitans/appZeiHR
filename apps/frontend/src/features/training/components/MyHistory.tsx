import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { listMyPractice, listMyResults, MY_PRACTICE_KEY, MY_RESULTS_KEY } from "@/api/exams";
import { DateInput } from "@/components/ui/DateInput";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { formatDateTime } from "@/features/documents/format";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { OutcomeBadge, PercentBar } from "@/features/training/components/OutcomeBadge";
import { PracticeHistoryModal } from "@/features/training/components/PracticeHistoryModal";
import { currentMonth, isCurrentMonth, localDay } from "@/features/training/monthRange";
import { getErrorDetail } from "@/lib/errors";
import { matchesAllWords } from "@/lib/text";
import { EXAM_KIND_LABELS, formatPercent, type ExamKind, type MyExam } from "@/types/exam";
import type { MyPractice, PracticeRow } from "@/types/practice";

const PAGE_SIZES = [10, 20, 50];

/** 1 kỳ đã có kết quả của mình: lý thuyết (đã thi) hoặc thực hành (đã được chấm) */
interface HistoryItem {
  key: string;
  kind: ExamKind;
  code: string;
  name: string;
  category: { id: number; name: string } | null;
  /** null = chờ chấm tự luận */
  passed: boolean | null;
  percent: number;
  passPercent: number;
  /** Lúc nộp bài / lúc được chấm của lượt tính kết quả */
  doneAt: string;
  detail: string;
  canRetake: boolean;
  /** Lý thuyết: trang bài thi. Thực hành: popup chi tiết tiêu chí */
  to?: string;
  practice?: PracticeRow;
}

function fromExam(exam: MyExam): HistoryItem[] {
  const { result } = exam;
  if (!result) return [];
  return [
    {
      key: `exam:${exam.id}`,
      kind: exam.kind,
      code: exam.code,
      name: exam.name,
      category: exam.category,
      passed: result.passed,
      percent: result.percent,
      passPercent: result.pass_percent,
      doneAt: result.submitted_at,
      detail: [
        result.passed === null
          ? `Còn ${result.ungraded_count} câu tự luận chờ chấm`
          : `Đúng ${result.correct_count}/${result.question_count} câu`,
        exam.attempt_count > 1 && `${exam.attempt_count} lần thi, tính lần tốt nhất`,
      ]
        .filter(Boolean)
        .join(" · "),
      canRetake: exam.can_retake,
      to: `/training/my-exams/${exam.id}`,
    },
  ];
}

function fromPractice({ survey, category, row }: MyPractice): HistoryItem {
  const { result, evaluations } = row;
  return {
    key: `practice:${survey.id}`,
    kind: survey.kind,
    code: survey.code,
    name: survey.name,
    category,
    passed: result.passed,
    percent: result.percent,
    passPercent: result.pass_percent,
    doneAt: result.created_at,
    detail: [
      `Đạt ${result.items.filter((i) => i.achieved).length}/${result.items.length} tiêu chí`,
      evaluations.length > 1 && `${evaluations.length} lần đánh giá, tính lần tốt nhất`,
    ]
      .filter(Boolean)
      .join(" · "),
    canRetake: false,
    practice: row,
  };
}

const OUTCOMES = {
  all: { label: "Đã tham gia", match: () => true, tone: "text-brand-700" },
  passed: { label: "Đạt", match: (i: HistoryItem) => i.passed === true, tone: "text-emerald-700" },
  failed: { label: "Không đạt", match: (i: HistoryItem) => i.passed === false, tone: "text-red-600" },
  pending: { label: "Chờ chấm", match: (i: HistoryItem) => i.passed === null, tone: "text-amber-700" },
};
type OutcomeKey = keyof typeof OUTCOMES;

const NO_FILTERS = { kind: "", category: "", from: "", to: "" };
const categoryKey = (item: HistoryItem) => (item.category ? `${item.kind}:${item.category.id}` : "");

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const linkButton =
  "min-h-[2.5rem] shrink-0 rounded-lg px-2 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500";
const emptyClass = "rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500";

/**
 * Mọi kỳ mình đã tham gia (lý thuyết + thực hành), chỉ dữ liệu của chính người đang đăng nhập. 4 ô số liệu tính theo bộ
 * lọc đang bật và cũng là nút lọc theo kết quả. Mặc định mọi thời gian.
 */
export function MyHistory({ title }: { title?: string }) {
  const exams = useQuery({ queryKey: MY_RESULTS_KEY, queryFn: listMyResults, staleTime: 0 });
  const practice = useQuery({ queryKey: MY_PRACTICE_KEY, queryFn: listMyPractice, staleTime: 0 });
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [outcome, setOutcome] = useState<OutcomeKey>("all");
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [viewing, setViewing] = useState<PracticeRow | null>(null);

  const error = exams.error ?? practice.error;
  const ready = exams.data && practice.data;
  const items = ready
    ? [...exams.data.flatMap(fromExam), ...practice.data.map(fromPractice)].sort((a, b) => b.doneAt.localeCompare(a.doneAt))
    : [];

  const heading = title && <h2 className="mb-3 font-semibold text-slate-900">{title}</h2>;
  if (!ready) {
    return (
      <section>
        {heading}
        <p className={`py-10 text-center text-sm ${error ? "text-red-600" : "text-slate-500"}`}>
          {error ? (getErrorDetail(error) ?? "Không tải được các kỳ đã tham gia. Vui lòng tải lại trang.") : "Đang tải..."}
        </p>
      </section>
    );
  }
  if (!items.length) {
    return (
      <section>
        {heading}
        <p className={emptyClass}>Bạn chưa tham gia kỳ khảo sát nào.</p>
      </section>
    );
  }

  const change = (next: Partial<typeof NO_FILTERS>) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
  };
  // Danh mục có thật trong các kỳ của mình; kỳ lý thuyết và thực hành có danh mục riêng
  const categories = new Map<string, HistoryItem>();
  for (const item of items) {
    if (item.category && (!filters.kind || item.kind === filters.kind)) categories.set(categoryKey(item), item);
  }
  const matched = items.filter((item) => {
    const day = localDay(item.doneAt);
    return (
      (!search.trim() || matchesAllWords(`${item.code} ${item.name}`, search)) &&
      (!filters.kind || item.kind === filters.kind) &&
      (!filters.category || categoryKey(item) === filters.category) &&
      (!filters.from || day >= filters.from) &&
      (!filters.to || day <= filters.to)
    );
  });
  const count = (key: OutcomeKey) => matched.filter(OUTCOMES[key].match).length;
  const graded = count("passed") + count("failed");
  const visible = matched.filter(OUTCOMES[outcome].match);
  const current = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const filtering = activeFilters > 0 || outcome !== "all" || !!search.trim();

  return (
    <section>
      {heading}
      <div className="mb-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {(Object.keys(OUTCOMES) as OutcomeKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={outcome === key}
              onClick={() => {
                setOutcome(outcome === key ? "all" : key);
                setPage(1);
              }}
              className={`min-w-0 rounded-xl px-1 py-2 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:px-4 ${
                outcome === key ? "bg-brand-100 ring-1 ring-inset ring-brand-300" : "bg-brand-50 hover:bg-brand-100/70"
              }`}
            >
              <strong className={`block text-xl font-extrabold tabular-nums ${OUTCOMES[key].tone}`}>{count(key)}</strong>
              <span className="block text-2xs leading-4 text-slate-600 sm:text-xs">{OUTCOMES[key].label}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Tỉ lệ đạt{" "}
          <strong className="tabular-nums text-slate-900">
            {graded ? formatPercent(Math.floor((count("passed") / graded) * 100)) : "—"}
          </strong>
          {graded > 0 && ` (${count("passed")}/${graded} kỳ đã có kết quả)`}
        </p>
        <div className="mt-3 flex gap-2 border-t border-slate-100 pt-3">
          <div className="relative min-w-0 flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              maxLength={200}
              placeholder="Tìm theo mã, tên kỳ"
              aria-label="Tìm theo mã, tên kỳ"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          </div>
          <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
        </div>
        <div className={`mt-2 ${filterPanelClass(showFilters).replace("sm:contents", "sm:grid sm:grid-cols-2 lg:grid-cols-4")}`}>
          <select
            value={filters.kind}
            onChange={(e) => change({ kind: e.target.value, category: "" })}
            aria-label="Lọc theo loại kỳ"
            className={selectClass}
          >
            <option value="">Loại kỳ</option>
            {Object.entries(EXAM_KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={filters.category}
            onChange={(e) => change({ category: e.target.value })}
            aria-label="Lọc theo danh mục"
            className={selectClass}
          >
            <option value="">Danh mục</option>
            {(Object.keys(EXAM_KIND_LABELS) as ExamKind[]).map((kind) => {
              const group = [...categories].filter(([, item]) => item.kind === kind);
              return (
                group.length > 0 && (
                  <optgroup key={kind} label={EXAM_KIND_LABELS[kind]}>
                    {group
                      .sort((a, b) => a[1].category!.name.localeCompare(b[1].category!.name, "vi"))
                      .map(([value, item]) => (
                        <option key={value} value={value}>
                          {item.category!.name}
                        </option>
                      ))}
                  </optgroup>
                )
              );
            })}
          </select>
          <DateInput
            label="Thực hiện từ ngày"
            placeholder="Từ ngày"
            value={filters.from}
            onChange={(from) => change({ from })}
            max={filters.to || undefined}
            inputClassName="py-2"
          />
          <DateInput
            label="Thực hiện đến ngày"
            placeholder="Đến ngày"
            value={filters.to}
            onChange={(to) => change({ to })}
            min={filters.from || undefined}
            inputClassName="py-2"
          />
        </div>
        <div className="mt-1 flex items-center justify-end gap-x-3 text-sm">
          {!isCurrentMonth(filters.from, filters.to) && (
            <button type="button" onClick={() => change(currentMonth())} className={linkButton}>
              Tháng này
            </button>
          )}
          {filtering && (
            <button
              type="button"
              onClick={() => {
                change(NO_FILTERS);
                setSearch("");
                setOutcome("all");
              }}
              className={linkButton}
            >
              Bỏ lọc
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className={emptyClass}>Không có kỳ nào khớp bộ lọc.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <ul className="divide-y divide-slate-100">
            {visible.slice((current - 1) * pageSize, current * pageSize).map((item) => (
              <li key={item.key}>
                {item.to ? (
                  <Link to={item.to} className={rowClass}>
                    <HistoryRow item={item} />
                  </Link>
                ) : (
                  <button type="button" onClick={() => setViewing(item.practice!)} className={rowClass}>
                    <HistoryRow item={item} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {visible.length > PAGE_SIZES[0] && (
            <Pagination
              page={current}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZES}
              total={visible.length}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          )}
        </div>
      )}
      {viewing && <PracticeHistoryModal row={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

const rowClass =
  "flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-brand-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500";

function HistoryRow({ item }: { item: HistoryItem }) {
  return (
    <>
      <span className="min-w-0 flex-1 md:grid md:grid-cols-2 md:items-center md:gap-6">
        <span className="block min-w-0">
          <span className="block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{item.name}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="tabular-nums">{item.code}</span>
            <ExamKindBadge kind={item.kind} />
            {item.category && <span className="min-w-0 [overflow-wrap:anywhere]">{item.category.name}</span>}
          </span>
        </span>
        <span className="mt-2 block min-w-0 md:mt-0">
          {item.passed !== null && (
            <PercentBar percent={item.percent} passPercent={item.passPercent} passed={item.passed} />
          )}
          <span className="mt-1 block text-xs text-slate-500">
            {item.detail} · Cần đạt {item.passPercent}% · {formatDateTime(item.doneAt)}
          </span>
        </span>
      </span>
      <span className="flex w-20 shrink-0 flex-col items-end gap-1">
        {item.passed !== null && (
          <strong className={`text-base font-bold tabular-nums ${item.passed ? "text-emerald-700" : "text-red-600"}`}>
            {formatPercent(item.percent)}
          </strong>
        )}
        <OutcomeBadge passed={item.passed} />
        {item.canRetake && <span className="text-xs font-medium text-brand-700">Thi lại được</span>}
      </span>
      <Icon name="chevron-right" className="hidden h-4 w-4 shrink-0 text-slate-400 sm:block" />
    </>
  );
}
