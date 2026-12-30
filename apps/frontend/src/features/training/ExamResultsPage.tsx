import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { blobErrorDetail } from "@/api/documents";
import {
  bulkArchiveSurveys,
  EXAM_ARCHIVE_INFO_KEY,
  EXAM_RESULTS_KEY,
  EXAMS_KEY,
  exportExamResults,
  GRADING_QUEUE_KEY,
  listExamResults,
  listResultPeople,
  MY_EXAMS_KEY,
  SURVEYS_KEY,
} from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { BulkActionBar, BulkButton } from "@/components/ui/BulkActionBar";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateInput } from "@/components/ui/DateInput";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RowCheckbox, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { reportBulk } from "@/features/training/bulkResult";
import { ExamDueText } from "@/features/training/components/ExamDueText";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { currentMonth, currentYear, formatDay, rangeText } from "@/features/training/monthRange";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { GradingNotice } from "@/features/training/components/GradingNotice";
import { MyHistory } from "@/features/training/components/MyHistory";
import { PersonResults, RESULT_PAGE_SIZES } from "@/features/training/components/PersonResults";
import { ResultCard, resultCheckClass, resultStripClass } from "@/features/training/components/ResultCard";
import { ExamResultRows, PracticeResultRows } from "@/features/training/components/ResultRows";
import { SurveyRefreshButton } from "@/features/training/components/SurveyRefreshButton";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useSurveyActions } from "@/features/training/useSurveyActions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRowSelection } from "@/hooks/useRowSelection";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import {
  candidateName,
  EXAM_OUTCOME_LABELS,
  type Candidate,
  type ExamOutcome,
  type ExamResultSummary,
  type GradingQueueItem,
  type ResultPeopleFilters,
} from "@/types/exam";
import { POSITION_LEVEL_LABELS, POSITION_LEVELS, type PositionLevel } from "@/types/personnel";

/** "Điều dưỡng, Bác sĩ +3" */
function shortList(names: string[], shown = 3): string {
  return names.length > shown ? `${names.slice(0, shown).join(", ")} +${names.length - shown}` : names.join(", ");
}

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const emptyClass = "rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500";

/** Người quản lý: kết quả các kỳ mình tạo (System Admin, CEO: mọi kỳ), kết quả của chính mình nằm ở trang Đào tạo nội bộ.
 *  Người khác: chỉ các kỳ mình đã tham gia. */
export function ExamResultsPage() {
  const canManage = useCanManageTraining();
  const token = useAuthStore((state) => state.token);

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

        {canManage ? <ManagerResults /> : <MyHistory />}
      </div>
    </PageShell>
  );
}

const NO_FILTERS = { user: "", department: "", position: "", level: "", outcome: "", archived: "" };
const ALL_TIME = { from: "", to: "" };
type ViewMode = "survey" | "person";
const VIEW_LABELS: Record<ViewMode, string> = { survey: "Theo kỳ khảo sát", person: "Theo nhân sự" };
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
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((state) => !!state.user && ACCESS_ADMIN_ROLES.includes(state.user.role));
  const [mode, setMode] = useState<ViewMode>("survey");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // Ngày thực hiện, user chốt mặc định: xem theo kỳ = tháng hiện tại, theo nhân sự = cả năm hiện tại; "" = không giới hạn
  const [ranges, setRanges] = useState(() => ({ survey: currentMonth(), person: currentYear() }));
  const range = ranges[mode];
  const defaultRange = mode === "person" ? currentYear() : currentMonth();
  const [pageSize, setPageSize] = useState(RESULT_PAGE_SIZES[0]);
  /** Trang đang xem, chỉ đúng với bộ lọc lúc bấm: đổi bộ lọc thì về trang 1 */
  const [paging, setPaging] = useState({ key: "", page: 1 });
  const setRange = (next: typeof ALL_TIME) => setRanges((prev) => ({ ...prev, [mode]: next }));
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const actions = useSurveyActions();

  function switchMode(next: ViewMode) {
    setMode(next);
    setSearchInput("");
  }

  function openForGrading(item: GradingQueueItem) {
    setMode("survey");
    setFilters(NO_FILTERS);
    setRanges((prev) => ({ ...prev, survey: ALL_TIME }));
    setSearchInput(item.code);
    setShowFilters(false);
    setOpenId(item.survey_id);
  }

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
    archived: filters.archived === "yes",
    performed_from: range.from || undefined,
    performed_to: range.to || undefined,
  };
  const listKey = [...EXAM_RESULTS_KEY, "list", params, search];
  const { data, isLoading, error, isPlaceholderData } = useQuery({
    queryKey: listKey,
    queryFn: () => listExamResults({ ...params, search: search || undefined }),
    enabled: mode === "survey",
    placeholderData: (previous) => previous,
  });
  /** Lấy số liệu mới nhất của RIÊNG 1 kỳ, thẻ giữ nguyên vị trí. false = kỳ không còn trong danh sách đang xem */
  async function refreshSurvey(id: number): Promise<boolean> {
    const [fresh] = await listExamResults({ ...peopleFilters, archived: params.archived, survey_id: id });
    if (!fresh) {
      await queryClient.invalidateQueries({ queryKey: [...EXAM_RESULTS_KEY, "list"] });
      return false;
    }
    // Danh sách người thi, bài tự luận đang mở và khung nhắc chấm phải khớp số liệu trên thẻ
    await Promise.all(
      [[...EXAM_RESULTS_KEY, id], [...EXAM_RESULTS_KEY, "practice", id], ["exam-essays", id], GRADING_QUEUE_KEY].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }, { throwOnError: true }),
      ),
    );
    queryClient.setQueryData<ExamResultSummary[]>(listKey, (old) => old?.map((item) => (item.survey.id === id ? fresh : item)));
    return true;
  }
  const peopleFilterCount = Object.values(filters).filter(Boolean).length;
  const activeFilters = peopleFilterCount + [range.from, range.to].filter(Boolean).length;
  const rangeLabel = rangeText(range.from, range.to);
  const pagingKey = JSON.stringify([params, search]);
  const total = data?.length ?? 0;
  const page = Math.min(paging.key === pagingKey ? paging.page : 1, Math.max(1, Math.ceil(total / pageSize)));
  const visible = (data ?? []).slice((page - 1) * pageSize, page * pageSize);
  const selection = useRowSelection(visible, (item) => item.survey.id);
  const exportMutation = useMutation({
    mutationFn: () => exportExamResults(selection.selected.map((item) => item.survey.id), peopleFilters),
    onSuccess: () => toast.success(`Đã xuất Excel ${selection.selected.length} kỳ`),
    onError: async (err) => {
      const detail = await blobErrorDetail(err);
      if (!detail) reportError(err);
      toast.error(detail ?? getErrorDetail(err) ?? "Không xuất được file Excel. Vui lòng thử lại.");
    },
  });

  const deletable = selection.selected.filter((item) => !item.survey.archived_at);
  const deleteMutation = useMutation({
    mutationFn: () => bulkArchiveSurveys(deletable.map((item) => item.survey.id)),
    onSuccess: (result) => {
      reportBulk(result, "chuyển vào Lưu trữ", "kỳ");
      selection.clear();
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được. Vui lòng thử lại."),
    onSettled: () => {
      setConfirmDelete(false);
      for (const queryKey of [EXAM_RESULTS_KEY, SURVEYS_KEY, EXAMS_KEY, MY_EXAMS_KEY, EXAM_ARCHIVE_INFO_KEY]) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });
  const toGrade = deletable.reduce((sum, item) => sum + item.to_grade, 0);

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
      <GradingNotice onOpen={openForGrading} />
      <div
        role="group"
        aria-label="Cách xem kết quả"
        className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 sm:max-w-sm"
      >
        {(Object.keys(VIEW_LABELS) as ViewMode[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => mode !== key && switchMode(key)}
            className={`min-h-[2.5rem] rounded-lg px-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              mode === key ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
            }`}
          >
            {VIEW_LABELS[key]}
          </button>
        ))}
      </div>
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
              placeholder={mode === "person" ? "Tìm nhân sự theo tên, tài khoản" : "Tìm theo mã, tên kỳ khảo sát"}
              aria-label={mode === "person" ? "Tìm nhân sự theo tên, tài khoản" : "Tìm theo mã, tên kỳ khảo sát"}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          </div>
          <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
        </div>
        <div className={`mt-2 ${filterPanelClass(showFilters).replace("sm:contents", "sm:grid sm:grid-cols-3")}`}>
          <SearchSelect
            value={filters.user}
            onChange={(value) => {
              setFilter("user", value);
              // Chọn 1 người = muốn xem người đó tham gia các kỳ nào, kết quả ra sao
              if (value && mode === "survey") switchMode("person");
            }}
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
          {filterSelect(
            "outcome",
            "Kết quả",
            Object.entries(EXAM_OUTCOME_LABELS).map(([value, label]) => ({ value, label })),
          )}
          <span className="contents max-sm:[&>select]:col-span-2">
            {filterSelect("archived", "Kỳ đang dùng", [{ value: "yes", label: "Kỳ trong Lưu trữ (đã xóa)" }])}
          </span>
          <DateInput
            label="Thực hiện từ ngày"
            placeholder="Thực hiện từ ngày"
            value={range.from}
            onChange={(value) => setRange({ ...range, from: value })}
            max={range.to || undefined}
            inputClassName="py-2"
          />
          <DateInput
            label="Thực hiện đến ngày"
            placeholder="Đến ngày"
            value={range.to}
            onChange={(value) => setRange({ ...range, to: value })}
            min={range.from || undefined}
            inputClassName="py-2"
          />
        </div>
        {people.isError && <p className="mt-2 text-xs text-red-600">Không tải được danh sách người thi để lọc.</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-slate-500">
          <span className="min-w-0 flex-1">
            {rangeLabel ? `Kỳ thực hiện ${rangeLabel}` : "Mọi thời gian"}
            {peopleFilterCount > 0 && " · Đang lọc"}
          </span>
          {(range.from !== defaultRange.from || range.to !== defaultRange.to) && (
            <button
              type="button"
              onClick={() => setRange(defaultRange)}
              className="min-h-[2.5rem] shrink-0 rounded-lg px-2 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              {mode === "person" ? "Năm nay" : "Tháng này"}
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

      {mode === "person" && (
        <PersonResults
          key={pagingKey}
          search={search}
          params={params}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          onShowAllTime={rangeLabel ? () => setRange(ALL_TIME) : undefined}
        />
      )}
      {mode === "survey" && (
      <>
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
            : "Chưa có kỳ khảo sát nào của bạn được công khai."}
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
            {deletable.length > 0 && (
              <BulkButton icon="trash" label="Xóa" danger onClick={() => setConfirmDelete(true)} />
            )}
          </BulkActionBar>
          <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 px-4 text-sm text-slate-600">
            <SelectAllCheckbox
              checked={selection.allSelected}
              indeterminate={selection.partlySelected}
              onChange={selection.toggleAll}
              label="Chọn tất cả kỳ trong trang"
            />
            Chọn tất cả {visible.length} kỳ trong trang
            <span className="ml-auto hidden text-xs text-slate-400 sm:inline">
              Tick các kỳ để xuất Excel{activeFilters ? " (theo bộ lọc đang bật)" : ""} hoặc xóa
            </span>
          </label>
        </div>
      )}
      <ul className={`space-y-4 transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
        {visible.map((item) => (
          <ExamResultCard
            key={item.survey.id}
            selected={selection.isSelected(item)}
            onSelect={() => selection.toggle(item)}
            item={item}
            filters={peopleFilters}
            onRefresh={() => refreshSurvey(item.survey.id)}
            open={openId === item.survey.id}
            onToggle={() => setOpenId(openId === item.survey.id ? null : item.survey.id)}
            onDelete={item.survey.archived_at ? undefined : () => actions.remove(item.survey, item.to_grade)}
            onRestore={item.survey.archived_at && isAdmin ? () => actions.restore(item.survey) : undefined}
          />
        ))}
      </ul>
      {total > 0 && (
        <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <Pagination
            page={page}
            pageSize={pageSize}
            pageSizeOptions={RESULT_PAGE_SIZES}
            total={total}
            onPageChange={(next) => setPaging({ key: pagingKey, page: next })}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPaging({ key: pagingKey, page: 1 });
            }}
          />
        </div>
      )}
      </>
      )}
      {actions.dialogs}
      {confirmDelete && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa ${deletable.length} kỳ khảo sát?`}
          message={
            <>
              Các kỳ cùng đề bên trong chuyển vào Lưu trữ, người thi không thấy nữa, ai đang làm dở vẫn được làm nốt. Kết
              quả còn nguyên, xem lại bằng bộ lọc Kỳ trong Lưu trữ.
              {toGrade > 0 && (
                <span className="mt-2 block rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                  Còn {toGrade} người chờ chấm tự luận trong các kỳ này.
                </span>
              )}
            </>
          }
          confirmLabel="Xóa"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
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
  onDelete,
  onRestore,
  onRefresh,
}: {
  onRefresh: () => Promise<boolean>;
  onDelete?: () => void;
  onRestore?: () => void;
  selected: boolean;
  onSelect: () => void;
  item: ExamResultSummary;
  filters: ResultPeopleFilters;
  open: boolean;
  onToggle: () => void;
}) {
  const { survey: exam, total, passed, failed, pending, in_progress, to_grade } = item;
  const practice = exam.kind === "practice";
  const audience = [shortList(item.positions), shortList(item.departments)].filter(Boolean).join(" · ");
  const facts = [
    { label: "Danh mục", value: exam.categories.map((c) => c.name).join(", ") || "—" },
    { label: "Đối tượng", value: audience || "—", title: [...item.positions, ...item.departments].join(", ") },
    { label: "Ngày thực hiện", value: exam.published_at ? formatDay(exam.published_at) : "Chưa công khai" },
    { label: "Người tạo", value: exam.created_by_name ?? "—" },
  ];
  const done = passed + failed + pending;
  const width = (count: number) => ({ width: `${total ? (count / total) * 100 : 0}%` });
  const legend = [
    { label: "Đạt", count: passed, dot: "bg-emerald-500" },
    { label: "Không đạt", count: failed, dot: "bg-red-500" },
    { label: "Chờ chấm", count: pending, dot: "bg-amber-500" },
    { label: "Đang làm", count: in_progress, dot: "bg-amber-300" },
    { label: "Chưa làm", count: total - done - in_progress, dot: "bg-slate-300" },
  ];
  return (
    <ResultCard
      open={open}
      selected={selected}
      alert={to_grade > 0}
      endLabel={`Hết kỳ ${exam.code}`}
      onCollapse={onToggle}
      header={
        <>
          <span className={resultCheckClass}>
            <RowCheckbox padded checked={selected} onChange={onSelect} label={`Chọn kỳ ${exam.code}`} />
          </span>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className={`block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ${
              open ? "focus-visible:ring-white" : "focus-visible:ring-brand-500"
            }`}
          >
            <span className={`${resultStripClass(open, selected)} pr-12 sm:pr-[9.5rem]`}>
              <span className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere] sm:text-base">{exam.name}</span>
              <span className="shrink-0 text-right sm:flex sm:flex-row-reverse sm:items-baseline sm:gap-2">
                <strong className={`block text-lg font-extrabold tabular-nums ${open ? "text-white" : "text-brand-700"}`}>
                  {practice ? (total ? Math.floor((passed / total) * 100) : 0) : total ? Math.floor((done / total) * 100) : 0}%
                </strong>
                <span className={`block text-xs ${open ? "text-brand-100" : "text-slate-600"}`}>
                  {practice ? `${passed}/${total} người đạt` : `${done}/${total} đã làm`}
                </span>
              </span>
              <Icon
                name="chevron-right"
                className={`h-5 w-5 shrink-0 transition-transform ${open ? "-rotate-90" : "rotate-90 text-brand-700"}`}
              />
            </span>
            <span className="block px-4 pb-4 pt-3">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span className="tabular-nums">{exam.code}</span>
                <ExamKindBadge kind={exam.kind} />
                {exam.archived_at ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Lưu trữ</span>
                ) : (
                  exam.status === "draft" && <ExamStatusBadge status={exam.status} />
                )}
                <span>{practice ? `${exam.criteria_count} tiêu chí` : `${exam.exam_count} đề`}</span>
                <span>Đạt từ {exam.pass_percent}%</span>
                {exam.essay_exam_count > 0 && <span>Có tự luận</span>}
                {!practice && exam.allow_retake && <span>Được thi lại</span>}
                {!practice && <ExamDueText exam={exam} />}
              </span>
              {to_grade > 0 && (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  <Icon name="edit" className="h-3.5 w-3.5" />
                  Cần chấm tự luận: {to_grade} người
                </span>
              )}
              <span className="mt-2 grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
                {facts.map((fact) => (
                  <span key={fact.label} className="min-w-0 max-sm:[overflow-wrap:anywhere] sm:truncate" title={fact.title ?? fact.value}>
                    <span className="text-slate-500">{fact.label}: </span>
                    <span className="text-slate-900">{fact.value}</span>
                  </span>
                ))}
              </span>
              <span className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <span className="bg-emerald-500" style={width(passed)} />
                <span className="bg-red-500" style={width(failed)} />
                <span className="bg-amber-500" style={width(pending)} />
                <span className="bg-amber-300" style={width(in_progress)} />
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
            </span>
          </button>
          {/* Máy tính: trên dải tiêu đề. Điện thoại: hàng riêng dưới thẻ, tên kỳ không bị ép hẹp thêm */}
          <SurveyRefreshButton
            code={exam.code}
            onRefresh={onRefresh}
            className="absolute right-12 top-2.5 hidden h-8 w-[5.75rem] sm:inline-flex"
          />
          <div className="flex justify-end px-4 pb-3 sm:hidden">
            <SurveyRefreshButton code={exam.code} onRefresh={onRefresh} className="relative inline-flex h-10 w-28" />
          </div>
          <span className={`absolute right-1 top-1.5 ${
              open ? "[&>button:active]:bg-white/20 [&>button]:text-white" : "[&>button]:text-brand-700"
            }`}>
            <ActionMenu
              title={`${exam.code} · ${exam.name}`}
              items={[
                onRestore && { icon: "refresh", label: "Khôi phục", onClick: onRestore },
                onDelete && { icon: "trash", label: "Xóa", danger: true, onClick: onDelete },
              ]}
            />
          </span>
        </>
      }
    >
      {practice ? <PracticeResultRows surveyId={exam.id} filters={filters} /> : <ExamResultRows examId={exam.id} filters={filters} />}
    </ResultCard>
  );
}
