import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { blobErrorDetail } from "@/api/documents";
import { EXAM_RESULTS_KEY, exportPeopleResults, listResultsByPerson, type ListResultsParams } from "@/api/exams";
import { BulkActionBar, BulkButton } from "@/components/ui/BulkActionBar";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { RowCheckbox, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { ResultCard, resultCheckClass, resultStripClass } from "@/features/training/components/ResultCard";
import { PracticeResultRow, TheoryResultRow } from "@/features/training/components/ResultRows";
import { formatDay } from "@/features/training/monthRange";
import { useRowSelection } from "@/hooks/useRowSelection";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { matchesAllWords } from "@/lib/text";
import { toast } from "@/lib/toast";
import { EXAM_KIND_LABELS, EXAM_OUTCOME_LABELS, type ExamOutcome, type PersonResult, type PersonSurvey } from "@/types/exam";

/** Số dòng mỗi trang của Kết quả đánh giá, cả 2 cách xem (user chốt) */
export const RESULT_PAGE_SIZES = [20, 30, 50];
const OUTCOMES: { key: ExamOutcome; dot: string }[] = [
  { key: "passed", dot: "bg-emerald-500" },
  { key: "failed", dot: "bg-red-500" },
  { key: "pending", dot: "bg-amber-500" },
  { key: "in_progress", dot: "bg-amber-300" },
  { key: "not_started", dot: "bg-slate-300" },
];

/** Xem theo nhân sự: mỗi người 1 thẻ, mở ra thấy mọi kỳ đã tham gia và kết quả từng kỳ. Tick nhiều người để xuất Excel;
 *  user chốt ở đây KHÔNG có xóa. */
export function PersonResults({
  search,
  params,
  pageSize,
  onPageSizeChange,
  onShowAllTime,
}: {
  search: string;
  params: Omit<ListResultsParams, "search">;
  /** Giữ ở trang cha: đổi bộ lọc không làm mất số người / trang đã chọn */
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  /** Có = đang giới hạn thời gian, cho nút xem tất cả */
  onShowAllTime?: () => void;
}) {
  const [page, setPage] = useState(1);
  /** Người đã tự bấm mở / thu; còn lại theo mặc định (chỉ 1 người khớp thì mở sẵn) */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const { data, isLoading, error, isPlaceholderData } = useQuery({
    queryKey: [...EXAM_RESULTS_KEY, "by-person", params],
    queryFn: () => listResultsByPerson(params),
    placeholderData: (previous) => previous,
  });
  const people = (data ?? []).filter((p) => !search || matchesAllWords(`${p.person_name} ${p.user?.username ?? ""}`, search));
  const current = Math.min(page, Math.max(1, Math.ceil(people.length / pageSize)));
  const visible = people.slice((current - 1) * pageSize, current * pageSize);
  const selection = useRowSelection(visible, (person) => person.key);
  const exportMutation = useMutation({
    mutationFn: () => exportPeopleResults(selection.selected.map((person) => person.key), params),
    onSuccess: () => toast.success(`Đã xuất Excel ${selection.selected.length} nhân sự`),
    onError: async (err) => {
      const detail = await blobErrorDetail(err);
      if (!detail) reportError(err);
      toast.error(detail ?? getErrorDetail(err) ?? "Không xuất được file Excel. Vui lòng thử lại.");
    },
  });
  if (!data) {
    return (
      <p className={`py-10 text-center text-sm ${isLoading ? "text-slate-500" : "text-red-600"}`}>
        {isLoading ? "Đang tải..." : (getErrorDetail(error) ?? "Không tải được kết quả. Vui lòng tải lại trang.")}
      </p>
    );
  }
  if (!people.length) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
        Không có nhân sự nào khớp{onShowAllTime ? " trong khoảng thời gian đang chọn" : ""}.
        {onShowAllTime && (
          <button
            type="button"
            onClick={onShowAllTime}
            className="mx-auto mt-2 block min-h-[2.5rem] rounded-lg px-3 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Xem tất cả thời gian
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      <div className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <BulkActionBar count={selection.selected.length} noun="nhân sự" onClear={selection.clear}>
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
            label="Chọn tất cả nhân sự trong trang"
          />
          Chọn tất cả {visible.length} người trong trang
          <span className="ml-auto hidden text-xs text-slate-400 sm:inline">Tick để xuất Excel theo bộ lọc đang bật</span>
        </label>
      </div>
      <ul className={`space-y-4 transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
        {visible.map((person) => {
          const open = toggled[person.key] ?? people.length === 1;
          return (
            <PersonCard
              key={person.key}
              person={person}
              selected={selection.isSelected(person)}
              onSelect={() => selection.toggle(person)}
              open={open}
              onToggle={() => setToggled((prev) => ({ ...prev, [person.key]: !open }))}
            />
          );
        })}
      </ul>
      <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <Pagination
          page={current}
          pageSize={pageSize}
          pageSizeOptions={RESULT_PAGE_SIZES}
          total={people.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            onPageSizeChange(size);
            setPage(1);
          }}
        />
      </div>
    </>
  );
}

function PersonCard({
  person,
  open,
  onToggle,
  selected,
  onSelect,
}: {
  person: PersonResult;
  open: boolean;
  onToggle: () => void;
  selected: boolean;
  onSelect: () => void;
}) {
  const counts = OUTCOMES.map((o) => ({ ...o, count: person.surveys.filter((s) => s.outcome === o.key).length })).filter(
    (o) => o.count > 0,
  );
  const passed = counts.find((c) => c.key === "passed")?.count ?? 0;
  return (
    <ResultCard
      open={open}
      selected={selected}
      endLabel={`Hết kết quả của ${person.person_name}`}
      onCollapse={onToggle}
      header={
        <>
          <span className={resultCheckClass}>
            <RowCheckbox padded checked={selected} onChange={onSelect} label={`Chọn ${person.person_name}`} />
          </span>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className={`block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ${
              open ? "focus-visible:ring-white" : "focus-visible:ring-brand-500"
            }`}
          >
            <span className={`${resultStripClass(open, selected)} pr-4`}>
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-700"
              >
                {(person.person_name.split(/\s+/).pop() ?? "").charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold [overflow-wrap:anywhere]">
                  {person.person_name}
                </span>
                <span className={`block text-xs [overflow-wrap:anywhere] ${open ? "text-brand-100" : "text-slate-600"}`}>
                  {[person.position_title, person.department_name].filter(Boolean).join(" · ") || person.user?.username}
                  {!person.user && " · Nhập tay"}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <strong className={`block text-xl font-extrabold tabular-nums ${open ? "text-white" : "text-brand-700"}`}>
                  {passed}/{person.surveys.length}
                </strong>
                <span className={`block text-xs ${open ? "text-brand-100" : "text-slate-600"}`}>kỳ đạt</span>
              </span>
              <Icon
                name="chevron-right"
                className={`h-5 w-5 shrink-0 transition-transform ${open ? "-rotate-90" : "rotate-90 text-brand-700"}`}
              />
            </span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2.5 text-xs text-slate-600">
              {counts.map((c) => (
                <span key={c.key} className="inline-flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${c.dot}`} />
                  {EXAM_OUTCOME_LABELS[c.key]} <strong className="tabular-nums text-slate-900">{c.count}</strong>
                </span>
              ))}
            </span>
          </button>
        </>
      }
    >
      <ul className="divide-y divide-slate-100">
        {person.surveys.map((item) => (
          <PersonSurveyRow key={item.survey.id} item={item} />
        ))}
      </ul>
    </ResultCard>
  );
}

function PersonSurveyRow({ item: { survey, theory, practice } }: { item: PersonSurvey }) {
  const subtitle = [
    survey.code,
    EXAM_KIND_LABELS[survey.kind],
    survey.published_at ? formatDay(survey.published_at) : "Chưa công khai",
    survey.archived && "Lưu trữ",
  ]
    .filter(Boolean)
    .join(" · ");
  if (theory) return <TheoryResultRow row={theory} surveyId={survey.id} title={survey.name} subtitle={subtitle} />;
  return practice && <PracticeResultRow row={practice} title={survey.name} subtitle={subtitle} />;
}
