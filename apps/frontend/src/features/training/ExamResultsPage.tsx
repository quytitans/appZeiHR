import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { blobErrorDetail } from "@/api/documents";
import {
  EXAM_RESULTS_KEY,
  exportExamResults,
  getExamResults,
  listExamResults,
  listMyResults,
  listResultPeople,
  MY_RESULTS_KEY,
} from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { BulkActionBar, BulkButton } from "@/components/ui/BulkActionBar";
import { DateInput } from "@/components/ui/DateInput";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RowCheckbox, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { formatDateTime } from "@/features/documents/format";
import { ExamDueText } from "@/features/training/components/ExamDueText";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { currentMonth, isCurrentMonth, rangeText } from "@/features/training/monthRange";
import { getPracticeResults } from "@/api/practice";
import { AttemptHistoryModal, findBestAttempt } from "@/features/training/components/AttemptHistoryModal";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { PracticeHistoryModal } from "@/features/training/components/PracticeHistoryModal";
import { OutcomeBadge, PercentBar } from "@/features/training/components/OutcomeBadge";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRowSelection } from "@/hooks/useRowSelection";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import {
  candidateName,
  EXAM_OUTCOME_LABELS,
  formatPercent,
  formatPoints,
  type Candidate,
  type ExamOutcome,
  type ExamResultRow,
  type ExamResultSummary,
  type MyExam,
  type ResultPeopleFilters,
} from "@/types/exam";
import { POSITION_LEVEL_LABELS, POSITION_LEVELS, type PositionLevel } from "@/types/personnel";
import type { PracticeRow } from "@/types/practice";

/** Ngày (giờ VN) của mốc UTC từ API */
function formatDay(value: string): string {
  return new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`).toLocaleDateString("vi-VN");
}

/** "Điều dưỡng, Bác sĩ +3" */
function shortList(names: string[], shown = 3): string {
  return names.length > shown ? `${names.slice(0, shown).join(", ")} +${names.length - shown}` : names.join(", ");
}

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const emptyClass = "rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500";

/** Người quản lý: mọi kỳ khảo sát đã công khai + kết quả của mình (nếu có thi). Người khác: chỉ các kỳ mình đã thi. */
export function ExamResultsPage() {
  const canManage = useCanManageTraining();
  const token = useAuthStore((state) => state.token);
  const mine = useQuery({ queryKey: MY_RESULTS_KEY, queryFn: listMyResults, enabled: !!token });

  if (!token) return <DocumentsLoginRequired icon="chart" message="Bạn cần đăng nhập để xem kết quả đánh giá." />;

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to="/training"
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          Đào tạo nội bộ
        </Link>
        <h1 className="mb-4 text-xl font-bold text-slate-900 sm:mb-6 sm:mt-2">
          {canManage ? "Kết quả đánh giá" : "Kết quả của tôi"}
        </h1>

        {canManage && <ManagerResults />}

        {(!canManage || !!mine.data?.length) && (
          <section className={canManage ? "mt-8" : ""}>
            {canManage && <h2 className="mb-3 font-semibold text-slate-900">Kết quả của tôi</h2>}
            {mine.isLoading && <p className="py-10 text-center text-sm text-slate-500">Đang tải...</p>}
            {mine.isError && (
              <p className="py-10 text-center text-sm text-red-600">Không tải được kết quả. Vui lòng tải lại trang.</p>
            )}
            {mine.data?.length === 0 && <p className={emptyClass}>Bạn chưa thi kỳ khảo sát nào.</p>}
            {!!mine.data?.length && <MyResults exams={mine.data} />}
          </section>
        )}
      </div>
    </PageShell>
  );
}

function MyResults({ exams }: { exams: MyExam[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {exams.map(
        (exam) =>
          exam.result && (
            <li key={exam.id}>
              <Link
                to={`/training/my-exams/${exam.id}`}
                className={`block h-full rounded-2xl border border-l-4 border-slate-200 bg-white p-4 shadow-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  exam.result.passed ? "border-l-emerald-500" : "border-l-red-500"
                }`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{exam.name}</span>
                  <OutcomeBadge passed={exam.result.passed} />
                </span>
                <span className="mt-2 flex items-center gap-3">
                  <strong
                    className={`text-2xl font-extrabold tabular-nums ${exam.result.passed ? "text-emerald-700" : "text-red-600"}`}
                  >
                    {formatPercent(exam.result.percent)}
                  </strong>
                  <span className="min-w-0 flex-1">
                    <PercentBar
                      percent={exam.result.percent}
                      passPercent={exam.result.pass_percent}
                      passed={exam.result.passed}
                    />
                  </span>
                </span>
                <span className="mt-2 block text-xs text-slate-500">
                  Đúng {exam.result.correct_count}/{exam.result.question_count} câu · Cần đạt {exam.result.pass_percent}% ·{" "}
                  {exam.attempt_count > 1 && `Cao nhất trong ${exam.attempt_count} lần · `}
                  {formatDateTime(exam.result.submitted_at)}
                </span>
              </Link>
            </li>
          ),
      )}
    </ul>
  );
}

const NO_FILTERS = { user: "", department: "", position: "", level: "", outcome: "" };
type Filters = typeof NO_FILTERS;

/** Các giá trị có thật trong danh sách người thi, xếp theo tên */
function distinct(people: Candidate[], id: (c: Candidate) => number | null, label: (c: Candidate) => string | null) {
  const found = new Map<number, string>();
  for (const person of people) {
    const key = id(person);
    if (key !== null) found.set(key, label(person) ?? "");
  }
  return [...found]
    .map(([value, text]) => ({ value: String(value), label: text }))
    .sort((x, y) => x.label.localeCompare(y.label, "vi"));
}

function ManagerResults() {
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // Ngày thực hiện: mặc định tháng hiện tại (user chốt); "" = không giới hạn
  const [range, setRange] = useState(currentMonth);
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const people = useQuery({ queryKey: [...EXAM_RESULTS_KEY, "people"], queryFn: listResultPeople });
  const options = useMemo(() => people.data ?? [], [people.data]);
  const departments = useMemo(() => distinct(options, (c) => c.department_id, (c) => c.department_name), [options]);
  // Chỉ hiện chức danh có trong cơ sở / phòng ban đang lọc
  const positions = useMemo(
    () =>
      distinct(
        filters.department ? options.filter((c) => String(c.department_id) === filters.department) : options,
        (c) => c.position_id,
        (c) => c.position_title,
      ),
    [options, filters.department],
  );
  const users = useMemo(
    () =>
      options.map((c) => ({
        value: String(c.id),
        label: candidateName(c),
        description: [c.position_title, c.department_name].filter(Boolean).join(" · ") || c.username,
        keywords: c.username,
      })),
    [options],
  );

  const peopleFilters: ResultPeopleFilters = {
    user_id: Number(filters.user) || undefined,
    department_id: Number(filters.department) || undefined,
    position_id: Number(filters.position) || undefined,
    level: (filters.level || undefined) as PositionLevel | undefined,
    outcome: (filters.outcome || undefined) as ExamOutcome | undefined,
  };
  const params = {
    ...peopleFilters,
    search: search || undefined,
    performed_from: range.from || undefined,
    performed_to: range.to || undefined,
  };
  const { data, isLoading, error, isPlaceholderData } = useQuery({
    queryKey: [...EXAM_RESULTS_KEY, "list", params],
    queryFn: () => listExamResults(params),
    placeholderData: (previous) => previous,
  });
  const peopleFilterCount = Object.values(filters).filter(Boolean).length;
  const activeFilters = peopleFilterCount + [range.from, range.to].filter(Boolean).length;
  const rangeLabel = rangeText(range.from, range.to);
  const selection = useRowSelection(data ?? [], (item) => item.survey.id);
  const exportMutation = useMutation({
    mutationFn: () => exportExamResults(selection.selected.map((item) => item.survey.id), peopleFilters),
    onSuccess: () => toast.success(`Đã xuất Excel ${selection.selected.length} kỳ`),
    onError: async (err) => {
      const detail = await blobErrorDetail(err);
      if (!detail) reportError(err);
      toast.error(detail ?? getErrorDetail(err) ?? "Không xuất được file Excel. Vui lòng thử lại.");
    },
  });

  const setFilter = (key: keyof Filters, value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value, ...(key === "department" ? { position: "" } : {}) }));
  const filterSelect = (key: keyof Filters, label: string, items: { value: string; label: string }[]) => (
    <select value={filters[key]} onChange={(e) => setFilter(key, e.target.value)} aria-label={`Lọc theo ${label}`} className={selectClass}>
      {/* Tên ngắn: 2 ô 1 hàng trên điện thoại vẫn đọc được hết */}
      <option value="">{label}</option>
      {items.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <div className="mb-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              maxLength={200}
              placeholder="Tìm theo mã, tên kỳ khảo sát"
              aria-label="Tìm theo mã, tên kỳ khảo sát"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          </div>
          <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
        </div>
        <div className={`mt-2 ${filterPanelClass(showFilters).replace("sm:contents", "sm:grid sm:grid-cols-3")}`}>
          <SearchSelect
            value={filters.user}
            onChange={(value) => setFilter("user", value)}
            options={users}
            emptyLabel="Người thi"
            placeholder="Gõ tên, tài khoản..."
            loading={people.isLoading}
            className="max-sm:col-span-2"
          />
          {filterSelect("department", "Cơ sở, phòng", departments)}
          {filterSelect("position", "Chức danh", positions)}
          {filterSelect(
            "level",
            "Zei Level",
            POSITION_LEVELS.map((l) => ({ value: l, label: POSITION_LEVEL_LABELS[l] })),
          )}
          <span className="contents max-sm:[&>select]:col-span-2">
            {filterSelect(
              "outcome",
              "Kết quả",
              Object.entries(EXAM_OUTCOME_LABELS).map(([value, label]) => ({ value, label })),
            )}
          </span>
          <DateInput
            label="Thực hiện từ ngày"
            placeholder="Thực hiện từ ngày"
            value={range.from}
            onChange={(value) => setRange((prev) => ({ ...prev, from: value }))}
            max={range.to || undefined}
            inputClassName="py-2"
          />
          <DateInput
            label="Thực hiện đến ngày"
            placeholder="Đến ngày"
            value={range.to}
            onChange={(value) => setRange((prev) => ({ ...prev, to: value }))}
            min={range.from || undefined}
            inputClassName="py-2"
          />
        </div>
        {people.isError && <p className="mt-2 text-xs text-red-600">Không tải được danh sách người thi để lọc.</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-slate-500">
          <span className="min-w-0 flex-1">
            {rangeLabel ? `Kỳ thực hiện ${rangeLabel}` : "Mọi thời gian"}
            {peopleFilterCount > 0 && " · Số liệu chỉ tính người khớp bộ lọc"}
          </span>
          {!isCurrentMonth(range.from, range.to) && (
            <button
              type="button"
              onClick={() => setRange(currentMonth())}
              className="min-h-[2.5rem] shrink-0 rounded-lg px-2 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Tháng này
            </button>
          )}
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilters(NO_FILTERS);
                setRange({ from: "", to: "" });
              }}
              className="min-h-[2.5rem] shrink-0 rounded-lg px-2 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Bỏ lọc
            </button>
          )}
        </div>
      </div>

      {isLoading && <p className="py-10 text-center text-sm text-slate-500">Đang tải...</p>}
      {!isLoading && !data && (
        <p className="py-10 text-center text-sm text-red-600">
          {getErrorDetail(error) ?? "Không tải được kết quả. Vui lòng tải lại trang."}
        </p>
      )}
      {data?.length === 0 && (
        <div className={emptyClass}>
          {search || activeFilters
            ? rangeLabel
              ? `Không có kỳ nào thực hiện ${rangeLabel} khớp bộ lọc.`
              : "Không có kết quả phù hợp."
            : "Chưa có kỳ khảo sát nào được công khai."}
          {rangeLabel && (
            <button
              type="button"
              onClick={() => setRange({ from: "", to: "" })}
              className="mx-auto mt-2 block min-h-[2.5rem] rounded-lg px-3 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Xem tất cả thời gian
            </button>
          )}
        </div>
      )}
      {!!data?.length && (
        <div className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <BulkActionBar count={selection.selected.length} noun="kỳ" onClear={selection.clear}>
            <BulkButton
              icon="download"
              label={exportMutation.isPending ? "Đang xuất..." : "Xuất Excel"}
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            />
          </BulkActionBar>
          <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 px-4 text-sm text-slate-600">
            <SelectAllCheckbox
              checked={selection.allSelected}
              indeterminate={selection.partlySelected}
              onChange={selection.toggleAll}
              label="Chọn tất cả kỳ"
            />
            Chọn tất cả {data.length} kỳ
            <span className="ml-auto hidden text-xs text-slate-400 sm:inline">
              Tick các kỳ để xuất Excel{activeFilters ? " (theo bộ lọc đang bật)" : ""}
            </span>
          </label>
        </div>
      )}
      <ul className={`space-y-3 transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
        {data?.map((item) => (
          <ExamResultCard
            key={item.survey.id}
            selected={selection.isSelected(item)}
            onSelect={() => selection.toggle(item)}
            item={item}
            filters={peopleFilters}
            open={openId === item.survey.id}
            onToggle={() => setOpenId(openId === item.survey.id ? null : item.survey.id)}
          />
        ))}
      </ul>
    </>
  );
}

function ExamResultCard({
  item,
  filters,
  open,
  onToggle,
  selected,
  onSelect,
}: {
  selected: boolean;
  onSelect: () => void;
  item: ExamResultSummary;
  filters: ResultPeopleFilters;
  open: boolean;
  onToggle: () => void;
}) {
  const { survey: exam, total, passed, failed, in_progress } = item;
  const practice = exam.kind === "practice";
  const audience = [shortList(item.positions), shortList(item.departments)].filter(Boolean).join(" · ");
  const facts = [
    { label: "Danh mục", value: exam.categories.map((c) => c.name).join(", ") || "—" },
    { label: "Đối tượng", value: audience || "—", title: [...item.positions, ...item.departments].join(", ") },
    { label: "Ngày thực hiện", value: exam.published_at ? formatDay(exam.published_at) : "Chưa công khai" },
  ];
  const done = passed + failed;
  const width = (count: number) => ({ width: `${total ? (count / total) * 100 : 0}%` });
  const legend = [
    { label: "Đạt", count: passed, dot: "bg-emerald-500" },
    { label: "Không đạt", count: failed, dot: "bg-red-500" },
    { label: "Đang làm", count: in_progress, dot: "bg-amber-400" },
    { label: "Chưa làm", count: total - done - in_progress, dot: "bg-slate-300" },
  ];
  return (
    <li
      className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${selected ? "border-brand-300 ring-1 ring-brand-300" : "border-slate-200"}`}
    >
      <div className={`flex items-stretch ${selected ? "bg-brand-50/60" : ""}`}>
        {/* Ô tick nằm ngoài nút mở thẻ (không lồng phần tử tương tác) */}
        <RowCheckbox padded checked={selected} onChange={onSelect} label={`Chọn kỳ ${exam.code}`} />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="block min-w-0 flex-1 py-4 pl-2 pr-4 text-left hover:bg-brand-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
        >
          <span className="flex items-start gap-3">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900 [overflow-wrap:anywhere] sm:text-base">{exam.name}</span>
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span className="tabular-nums">{exam.code}</span>
                <ExamKindBadge kind={exam.kind} />
                {exam.archived_at ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Lưu trữ</span>
                ) : (
                  exam.status === "draft" && <ExamStatusBadge status={exam.status} />
                )}
                <span>{practice ? `${exam.criteria_count} tiêu chí` : `${exam.exam_count} đề`}</span>
                <span>Đạt từ {exam.pass_percent}%</span>
                {!practice && exam.allow_retake && <span>Được thi lại</span>}
                {!practice && <ExamDueText exam={exam} />}
              </span>
              <span className="mt-2 grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-3">
                {facts.map((fact) => (
                  <span key={fact.label} className="min-w-0 truncate" title={fact.title ?? fact.value}>
                    <span className="text-slate-400">{fact.label}: </span>
                    <span className="text-slate-700">{fact.value}</span>
                  </span>
                ))}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <strong className="block text-xl font-extrabold tabular-nums text-brand-700">
                {practice ? (total ? Math.floor((passed / total) * 100) : 0) : total ? Math.floor((done / total) * 100) : 0}%
              </strong>
              <span className="block text-xs text-slate-500">
                {practice ? `${passed}/${total} người đạt` : `${done}/${total} đã làm`}
              </span>
            </span>
            <Icon
              name="chevron-right"
              className={`mt-1 h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
            />
          </span>
          <span className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            <span className="bg-emerald-500" style={width(passed)} />
            <span className="bg-red-500" style={width(failed)} />
            <span className="bg-amber-400" style={width(in_progress)} />
          </span>
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {legend
              .filter((l) => l.count > 0)
              .map((l) => (
                <span key={l.label} className="inline-flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${l.dot}`} />
                  {l.label} <strong className="tabular-nums text-slate-900">{l.count}</strong>
                </span>
              ))}
          </span>
        </button>
      </div>
      {open && (practice ? <PracticeResultRows surveyId={exam.id} filters={filters} /> : <ExamResultRows examId={exam.id} filters={filters} />)}
    </li>
  );
}

const PRACTICE_FILTERS = {
  all: { label: "Tất cả", match: () => true },
  passed: { label: "Đạt", match: (r: PracticeRow) => r.result.passed },
  failed: { label: "Không đạt", match: (r: PracticeRow) => !r.result.passed },
};
type PracticeFilter = keyof typeof PRACTICE_FILTERS;

/** Kỳ thực hành: mỗi người được chấm 1 dòng, lấy lần tốt nhất; nút lịch sử khi chấm nhiều lần */
function PracticeResultRows({ surveyId, filters }: { surveyId: number; filters: ResultPeopleFilters }) {
  const [filter, setFilter] = useState<PracticeFilter>("all");
  const [history, setHistory] = useState<PracticeRow | null>(null);
  const { data: rows, isLoading, error } = useQuery({
    queryKey: [...EXAM_RESULTS_KEY, "practice", surveyId, filters],
    queryFn: () => getPracticeResults(surveyId, filters),
    placeholderData: (previous) => previous,
  });
  if (!rows) {
    return (
      <p className={`border-t border-slate-200 px-4 py-6 text-center text-sm ${isLoading ? "text-slate-500" : "text-red-600"}`}>
        {isLoading ? "Đang tải..." : (getErrorDetail(error) ?? "Không tải được chi tiết. Vui lòng thử lại.")}
      </p>
    );
  }
  const visible = rows.filter(PRACTICE_FILTERS[filter].match);
  return (
    <div className="border-t border-slate-200">
      <div className="no-scrollbar flex gap-2 overflow-x-auto bg-brand-50/70 px-4 py-2">
        {(Object.keys(PRACTICE_FILTERS) as PracticeFilter[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`min-h-[2.5rem] shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              filter === key ? "bg-brand-700 text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200"
            }`}
          >
            {PRACTICE_FILTERS[key].label} {rows.filter(PRACTICE_FILTERS[key].match).length}
          </button>
        ))}
      </div>
      {visible.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Chưa có ai được đánh giá.</p>}
      <ul className="divide-y divide-slate-100">
        {visible.map((row) => (
          <li key={row.key} className="flex items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 sm:grid sm:grid-cols-2 sm:items-start sm:gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{row.person_name}</p>
                <p className="truncate text-xs text-slate-500">
                  {[row.position_title, row.department_name].filter(Boolean).join(" · ") || row.user?.username}
                  {!row.user && " · Nhập tay"}
                </p>
              </div>
              <div className="mt-1.5 min-w-0 sm:mt-0">
                <PercentBar percent={row.result.percent} passPercent={row.result.pass_percent} passed={row.result.passed} />
                <p className="mt-1 text-xs text-slate-500">
                  {formatPoints(row.result.score)}/{formatPoints(row.result.total_points)} điểm ·{" "}
                  {formatDateTime(row.result.created_at)}
                  {row.result.evaluator_name && ` · ${row.result.evaluator_name} chấm`}
                </p>
                <button
                  type="button"
                  onClick={() => setHistory(row)}
                  className="mt-0.5 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg text-xs font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-0"
                >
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
          </li>
        ))}
      </ul>
      {history && <PracticeHistoryModal row={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

const ROW_FILTERS = {
  all: { label: "Tất cả", match: () => true },
  passed: { label: "Đạt", match: (r: ExamResultRow) => !!r.result?.passed },
  failed: { label: "Không đạt", match: (r: ExamResultRow) => r.result?.passed === false },
  waiting: { label: "Chưa xong", match: (r: ExamResultRow) => !r.result },
};
type RowFilter = keyof typeof ROW_FILTERS;

function ExamResultRows({ examId, filters }: { examId: number; filters: ResultPeopleFilters }) {
  const [filter, setFilter] = useState<RowFilter>("all");
  const { data: rows, isLoading, error } = useQuery({
    queryKey: [...EXAM_RESULTS_KEY, examId, filters],
    queryFn: () => getExamResults(examId, filters),
    placeholderData: (previous) => previous,
  });

  if (!rows) {
    return (
      <p className={`border-t border-slate-200 px-4 py-6 text-center text-sm ${isLoading ? "text-slate-500" : "text-red-600"}`}>
        {isLoading ? "Đang tải..." : (getErrorDetail(error) ?? "Không tải được chi tiết. Vui lòng thử lại.")}
      </p>
    );
  }
  const visible = rows.filter(ROW_FILTERS[filter].match);
  return (
    <div className="border-t border-slate-200">
      <div className="no-scrollbar flex gap-2 overflow-x-auto bg-brand-50/70 px-4 py-2">
        {(Object.keys(ROW_FILTERS) as RowFilter[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`min-h-[2.5rem] shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              filter === key ? "bg-brand-700 text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200"
            }`}
          >
            {ROW_FILTERS[key].label} {rows.filter(ROW_FILTERS[key].match).length}
          </button>
        ))}
      </div>
      {visible.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Không có ai.</p>}
      <ul className="divide-y divide-slate-100">
        {visible.map((row) => (
          <ResultRow key={row.user.id} row={row} />
        ))}
      </ul>
    </div>
  );
}

/** Quá nhiều lần thi thì chỉ hiện các lần gần nhất, tránh dòng quá dài */
function ResultRow({ row: { user, outcome, result, attempts, retaking } }: { row: ExamResultRow }) {
  const leaves = attempts.reduce((sum, a) => sum + a.leave_count, 0);
  /** Đề của lượt được tính kết quả (mỗi lượt có thể là 1 đề khác trong kỳ) */
  const bestCode = findBestAttempt(attempts, result)?.exam_code;
  const [historyOpen, setHistoryOpen] = useState(false);
  const name = candidateName(user);
  const tone = !result ? "bg-slate-100 text-slate-500" : result.passed ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700";
  return (
    <li className={`flex items-center gap-3 px-4 py-3 ${result ? (result.passed ? "bg-emerald-50/40" : "bg-red-50/40") : ""}`}>
      <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${tone}`}>
        {(name.split(/\s+/).pop() ?? name).charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{name}</p>
          <p className="text-xs text-slate-500">
            {[user.position_title, user.department_name].filter(Boolean).join(" · ") || user.username}
          </p>
        </div>
        {result && (
          <div className="mt-1.5 min-w-0 sm:mt-0">
            <PercentBar percent={result.percent} passPercent={result.pass_percent} passed={result.passed} />
            <p className="mt-1 text-xs text-slate-500">
              {result.end_reason === "stopped" ? "Dừng thi" : `Đúng ${result.correct_count}/${result.question_count} câu`}
              {result.end_reason === "timed_out" && " · Hết giờ"}
              {bestCode && ` · Đề ${bestCode}`}
              {` · ${formatDateTime(result.submitted_at)}`}
            </p>
            {attempts.length > 1 && (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="mt-0.5 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg text-xs font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-h-0"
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
            <strong className={`text-base font-bold tabular-nums ${result.passed ? "text-emerald-700" : "text-red-600"}`}>
              {formatPercent(result.percent)}
            </strong>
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
      {historyOpen && (
        <AttemptHistoryModal
          title={`Lịch sử thi: ${candidateName(user)}`}
          subtitle={[user.position_title, user.department_name].filter(Boolean).join(" · ") || user.username}
          attempts={attempts}
          result={result}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </li>
  );
}
