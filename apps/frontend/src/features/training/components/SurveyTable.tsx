import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import {
  bulkArchiveSurveys,
  bulkSetSurveyStatus,
  EXAM_ARCHIVE_INFO_KEY,
  EXAM_RESULTS_KEY,
  EXAMS_KEY,
  listSurveys,
  MY_EXAMS_KEY,
  SURVEYS_KEY,
} from "@/api/exams";
import { listPracticeCategories, PRACTICE_CATEGORIES_KEY } from "@/api/practice";
import { listQuestionCategories } from "@/api/training";
import { ActionMenu, type ActionItem } from "@/components/ui/ActionMenu";
import { BulkActionBar, BulkButton } from "@/components/ui/BulkActionBar";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateInput } from "@/components/ui/DateInput";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { RowCheckbox, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { formatDateTime } from "@/features/documents/format";
import { reportBulk } from "@/features/training/bulkResult";
import { ExamDueText } from "@/features/training/components/ExamDueText";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { ExamKindModal } from "@/features/training/components/ExamKindModal";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import {
  ALL_DATES,
  currentMonth,
  dateParamValue,
  isCurrentMonth,
  rangeText,
  readDateParam,
} from "@/features/training/monthRange";
import { SurveyClosedBadge, SurveyLockButton } from "@/features/training/components/SurveyLock";
import { SurveyExamsModal } from "@/features/training/components/SurveyExamsModal";
import { useSurveyActions } from "@/features/training/useSurveyActions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRowSelection } from "@/hooks/useRowSelection";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { SurveySummary } from "@/types/exam";
import type { BulkResult } from "@/types/training";

type BulkKind = "publish" | "draft" | "delete";

/** User chốt: mặc định 10 kỳ mỗi trang, chọn được 20 / 30 / 50 */
const PAGE_SIZE_OPTIONS = [10, 20, 30, 50];

/** Tham số trên URL có tiền tố riêng để không đụng bộ lọc của bảng đề bên dưới */
const P = {
  search: "ks_search",
  from: "ks_from",
  to: "ks_to",
  category: "ks_category",
  practiceCategory: "ks_pcategory",
  page: "ks_page",
  size: "ks_size",
};

const isPractice = (survey: SurveySummary) => survey.kind === "practice";
/** Kỳ thực hành có trang cấu hình riêng */
export const surveyPath = (survey: Pick<SurveySummary, "id" | "kind">) =>
  survey.kind === "practice" ? `/training/practice/${survey.id}` : `/training/surveys/${survey.id}`;
const canEvaluate = (survey: SurveySummary) => isPractice(survey) && survey.status === "published" && !survey.is_closed;

/** "2/3 đề sẵn sàng": đề đủ câu và đủ điểm mới được giao cho người thi. Kỳ thực hành: số tiêu chí */
function ExamsText({ survey }: { survey: SurveySummary }) {
  if (isPractice(survey)) return <>{survey.criteria_count} tiêu chí</>;
  if (!survey.exam_count) return <span className="text-amber-700">Chưa có đề</span>;
  return (
    <>
      {survey.exam_count} đề
      {survey.ready_exam_count < survey.exam_count && (
        <span className={survey.ready_exam_count ? "text-slate-500" : "text-amber-700"}>
          {" "}
          ({survey.ready_exam_count} sẵn sàng)
        </span>
      )}
    </>
  );
}

/** "Phòng cháy chữa cháy, An toàn lao động" - kỳ chưa có đề thì để trống */
const categoryText = (survey: SurveySummary) => survey.categories.map((c) => c.name).join(", ");

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

const configText = (survey: SurveySummary) =>
  isPractice(survey)
    ? `Chấm theo checklist · Đạt từ ${survey.pass_percent}%`
    : `${survey.duration_minutes} phút · Đạt từ ${survey.pass_percent}%${survey.allow_retake ? " · Được thi lại" : ""}`;

/** Cột người thi: kỳ thực hành là số lượt đã chấm */
function PeopleText({ survey, long }: { survey: SurveySummary; long?: boolean }) {
  if (isPractice(survey)) return <>{survey.evaluation_count} lượt đánh giá</>;
  if (!survey.candidate_count) return <span className="text-amber-700">{long ? "Chưa chọn người thi" : "Chưa chọn"}</span>;
  return <>{long ? `${survey.candidate_count} người thi` : survey.candidate_count}</>;
}

/** Bảng Kỳ khảo sát, nằm trên bảng đề thi. Tìm theo mã / tên, lọc theo danh mục, ngày tạo; 10 / 20 / 30 / 50 kỳ mỗi trang. */
export function SurveyTable() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const actions = useSurveyActions();

  const page = Math.max(1, Math.floor(Number(searchParams.get(P.page))) || 1);
  const sizeParam = Number(searchParams.get(P.size));
  const pageSize = PAGE_SIZE_OPTIONS.includes(sizeParam) ? sizeParam : PAGE_SIZE_OPTIONS[0];
  const search = searchParams.get(P.search) ?? "";
  // Mặc định: kỳ tạo trong tháng hiện tại (user chốt)
  const month = currentMonth();
  const createdFrom = readDateParam(searchParams.get(P.from), month.from);
  const createdTo = readDateParam(searchParams.get(P.to), month.to);
  const categoryId = Math.floor(Number(searchParams.get(P.category))) || undefined;
  const practiceCategoryId = Math.floor(Number(searchParams.get(P.practiceCategory))) || undefined;
  const activeFilters = [createdFrom, createdTo, categoryId || practiceCategoryId].filter(Boolean).length;

  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [showFilters, setShowFilters] = useState(false);
  const [creating, setCreating] = useState<"kind" | "theory" | null>(null);
  const [bulkDialog, setBulkDialog] = useState<BulkKind | null>(null);
  const queryClient = useQueryClient();

  function updateParams(patch: Record<string, string | number | undefined>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === "") next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    if (debouncedSearch !== search) updateParams({ [P.search]: debouncedSearch, [P.page]: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const params = {
    search: search || undefined,
    created_from: createdFrom || undefined,
    created_to: createdTo || undefined,
    category_id: categoryId,
    practice_category_id: practiceCategoryId,
    page,
    page_size: pageSize,
  };
  const { data: categories = [] } = useQuery({ queryKey: ["question-categories"], queryFn: listQuestionCategories });
  const { data: practiceCategories = [] } = useQuery({
    queryKey: PRACTICE_CATEGORIES_KEY,
    queryFn: listPracticeCategories,
  });
  const { data, isLoading, isError } = useQuery({
    queryKey: [...SURVEYS_KEY, params],
    queryFn: () => listSurveys(params),
    placeholderData: (previous) => previous,
  });

  // Xóa kỳ cuối cùng của trang cuối -> lùi về trang còn dữ liệu
  const lastPage = data ? Math.max(1, Math.ceil(data.total / pageSize)) : page;
  useEffect(() => {
    if (page > lastPage) updateParams({ [P.page]: lastPage === 1 ? undefined : lastPage });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, lastPage]);

  const surveys = data?.items ?? [];
  const firstNumber = (page - 1) * pageSize + 1;
  const selection = useRowSelection(surveys, (survey) => survey.id);
  const selected = selection.selected;
  // Chỉ gửi các kỳ thật sự đổi trạng thái
  const drafts = selected.filter((survey) => survey.status === "draft");
  const published = selected.filter((survey) => survey.status === "published");

  const bulkMutation = useMutation({
    mutationFn: (job: { run: () => Promise<BulkResult>; action: string }) => job.run(),
    onSuccess: (result, job) => {
      reportBulk(result, job.action, "kỳ");
      selection.clear();
      setBulkDialog(null);
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không thực hiện được. Vui lòng thử lại."),
    onSettled: () => {
      for (const key of [SURVEYS_KEY, EXAMS_KEY, EXAM_ARCHIVE_INFO_KEY, MY_EXAMS_KEY, EXAM_RESULTS_KEY])
        queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const ids = (items: SurveySummary[]) => items.map((survey) => survey.id);
  const bulkJobs: Record<BulkKind, { run: () => Promise<BulkResult>; action: string }> = {
    publish: { run: () => bulkSetSurveyStatus(ids(drafts), "published"), action: "công khai" },
    draft: { run: () => bulkSetSurveyStatus(ids(published), "draft"), action: "chuyển về nháp" },
    delete: { run: () => bulkArchiveSurveys(ids(selected)), action: "chuyển vào Lưu trữ" },
  };
  const evaluate = (survey: SurveySummary) => navigate(`/training/practice/${survey.id}/evaluate`);
  const rowActions = (survey: SurveySummary): ActionItem[] =>
    isPractice(survey)
      ? [
          ...(canEvaluate(survey) ? [{ icon: "check" as const, label: "Đánh giá", onClick: () => evaluate(survey) }] : []),
          { icon: "edit", label: "Cấu hình", onClick: () => navigate(surveyPath(survey)) },
          { icon: "trash", label: "Xóa", danger: true, onClick: () => actions.remove(survey) },
        ]
      : [
          { icon: "personnel", label: "Chọn người thi", onClick: () => actions.editCandidates(survey) },
          { icon: "plus", label: "Thêm đề", onClick: () => actions.addExams(survey) },
          { icon: "trash", label: "Xóa", danger: true, onClick: () => actions.remove(survey) },
        ];
  /** Kỳ thực hành: nền và vạch trái màu thương hiệu để tách khỏi kỳ lý thuyết */
  const practiceRow = "bg-brand-50/80 hover:bg-brand-50";
  const dateRangeError = !!createdFrom && !!createdTo && createdFrom > createdTo;

  return (
    <section aria-labelledby="survey-table-title" className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 px-3 pt-3 sm:px-4 sm:pt-4">
        <div className="min-w-0">
          <h2 id="survey-table-title" className="font-semibold text-slate-900">
            Kỳ khảo sát
          </h2>
          <p className="text-sm text-slate-500">
            {data ? `${data.total} kỳ` : "Đang tải..."}
            {rangeText(createdFrom, createdTo) && ` · tạo ${rangeText(createdFrom, createdTo)}`}
          </p>
        </div>
        <Button onClick={() => setCreating("kind")} className="shrink-0">
          <Icon name="plus" className="h-4 w-4" />
          <span className="sm:hidden">Tạo kỳ</span>
          <span className="max-sm:hidden">Tạo kỳ khảo sát</span>
        </Button>
      </div>

      <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:flex-wrap sm:items-start sm:gap-3 sm:p-4">
        <div className="flex gap-2 sm:contents">
          <div className="relative w-full sm:max-w-sm">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              maxLength={200}
              placeholder="Tìm theo mã, tên kỳ khảo sát"
              aria-label="Tìm theo mã, tên kỳ khảo sát"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          </div>
          <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
        </div>
        <div className={filterPanelClass(showFilters)}>
          {/* 2 bộ danh mục riêng: kỳ lý thuyết theo danh mục câu hỏi của đề, kỳ thực hành theo danh mục thực hành */}
          <select
            value={categoryId ? `q${categoryId}` : practiceCategoryId ? `p${practiceCategoryId}` : ""}
            onChange={(e) => {
              const [kind, id] = [e.target.value.slice(0, 1), e.target.value.slice(1)];
              updateParams({
                [P.category]: kind === "q" ? id : undefined,
                [P.practiceCategory]: kind === "p" ? id : undefined,
                [P.page]: undefined,
              });
            }}
            aria-label="Lọc theo danh mục"
            className={`${selectClass} max-sm:col-span-2 sm:w-56`}
          >
            <option value="">Tất cả danh mục</option>
            <optgroup label="Kỳ lý thuyết (danh mục câu hỏi)">
              {categories.map((c) => (
                <option key={`q${c.id}`} value={`q${c.id}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            {practiceCategories.length > 0 && (
              <optgroup label="Kỳ thực hành">
                {practiceCategories.map((c) => (
                  <option key={`p${c.id}`} value={`p${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <DateInput
            label="Tạo từ ngày"
            placeholder="Tạo từ ngày"
            value={createdFrom}
            onChange={(value) => updateParams({ [P.from]: dateParamValue(value), [P.page]: undefined })}
            max={createdTo || undefined}
            className="sm:w-44"
            inputClassName="py-2"
          />
          <DateInput
            label="Tạo đến ngày"
            placeholder="Đến ngày"
            value={createdTo}
            onChange={(value) => updateParams({ [P.to]: dateParamValue(value), [P.page]: undefined })}
            min={createdFrom || undefined}
            className="sm:w-44"
            inputClassName="py-2"
          />
          {!isCurrentMonth(createdFrom, createdTo) && (
            <button
              type="button"
              onClick={() => updateParams({ [P.from]: undefined, [P.to]: undefined, [P.page]: undefined })}
              className="min-h-[2.5rem] rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 max-sm:justify-self-start"
            >
              Tháng này
            </button>
          )}
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() =>
                updateParams({
                  [P.from]: ALL_DATES,
                  [P.to]: ALL_DATES,
                  [P.category]: undefined,
                  [P.practiceCategory]: undefined,
                  [P.page]: undefined,
                })
              }
              className="min-h-[2.5rem] rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 max-sm:justify-self-start"
            >
              Bỏ lọc
            </button>
          )}
        </div>
      </div>

      <BulkActionBar count={selected.length} noun="kỳ" onClear={selection.clear}>
        {drafts.length > 0 && (
          <BulkButton icon="check" label={`Công khai (${drafts.length})`} onClick={() => setBulkDialog("publish")} />
        )}
        {published.length > 0 && (
          <BulkButton icon="lock" label={`Về nháp (${published.length})`} onClick={() => setBulkDialog("draft")} />
        )}
        <BulkButton icon="trash" label="Xóa" danger onClick={() => setBulkDialog("delete")} />
      </BulkActionBar>

      {dateRangeError && (
        <p className="px-4 pt-3 text-sm text-red-600">Ngày bắt đầu đang sau ngày kết thúc, không có kỳ nào khớp.</p>
      )}
      {isError && (
        <p className="px-4 py-8 text-center text-sm text-red-600">
          Không tải được danh sách kỳ khảo sát. Vui lòng tải lại trang.
        </p>
      )}
      {isLoading && <p className="px-4 py-8 text-center text-sm text-slate-400">Đang tải...</p>}
      {!isError && data?.total === 0 && (
        <div className="px-4 py-8 text-center text-sm text-slate-400">
          {search || activeFilters
            ? rangeText(createdFrom, createdTo)
              ? `Không có kỳ khảo sát nào tạo ${rangeText(createdFrom, createdTo)} khớp bộ lọc.`
              : "Không tìm thấy kỳ khảo sát phù hợp."
            : "Chưa có kỳ khảo sát nào. Bấm Tạo kỳ khảo sát để bắt đầu."}
          {(createdFrom || createdTo) && (
            <button
              type="button"
              onClick={() => updateParams({ [P.from]: ALL_DATES, [P.to]: ALL_DATES, [P.page]: undefined })}
              className="mx-auto mt-2 block min-h-[2.5rem] rounded-lg px-3 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Xem tất cả thời gian
            </button>
          )}
        </div>
      )}

      {surveys.length > 0 && (
        <>
          <table className="hidden w-full text-left text-sm xl:table">
            <thead className="bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 py-3 pl-4 pr-0">
                  <SelectAllCheckbox
                    checked={selection.allSelected}
                    indeterminate={selection.partlySelected}
                    onChange={selection.toggleAll}
                    label="Chọn tất cả kỳ trong trang"
                  />
                </th>
                <th className="w-14 px-4 py-3 text-center">STT</th>
                <th className="w-24 px-3 py-3">Mã</th>
                <th className="min-w-[15rem] px-3 py-3">Tên kỳ khảo sát</th>
                <th className="w-36 px-3 py-3">Danh mục</th>
                <th className="w-28 px-3 py-3">Đề thi</th>
                <th className="w-24 px-3 py-3">Người thi</th>
                <th className="w-32 px-3 py-3">Trạng thái</th>
                <th className="w-28 px-3 py-3">Ngày tạo</th>
                <th className="w-44 px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {surveys.map((survey, index) => (
                <tr
                  key={survey.id}
                  className={`align-top ${
                    selection.isSelected(survey)
                      ? "bg-brand-100/60"
                      : isPractice(survey)
                        ? practiceRow
                        : "hover:bg-brand-50/40"
                  }`}
                >
                  <td className={`py-3.5 pl-4 pr-0 ${isPractice(survey) ? "shadow-[inset_4px_0_0_#21408F]" : ""}`}>
                    <RowCheckbox
                      checked={selection.isSelected(survey)}
                      onChange={() => selection.toggle(survey)}
                      label={`Chọn kỳ ${survey.code}`}
                    />
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums text-slate-500">
                    {firstNumber + index}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">
                    <span className="block">{survey.code}</span>
                    {isPractice(survey) && <ExamKindBadge kind="practice" />}
                  </td>
                  <td className="px-3 py-3">
                    <Link
                      to={surveyPath(survey)}
                      className="rounded font-medium text-slate-900 [overflow-wrap:anywhere] hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      {survey.name}
                    </Link>
                    <span className="mt-0.5 block text-xs text-slate-500">{configText(survey)}</span>
                  </td>
                  <td className="px-3 py-3 text-slate-600 [overflow-wrap:anywhere]">
                    {categoryText(survey) || <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <ExamsText survey={survey} />
                  </td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">
                    <PeopleText survey={survey} />
                  </td>
                  <td className="px-3 py-3">
                    <span className="flex flex-wrap gap-1">
                      <ExamStatusBadge status={survey.status} />
                      {survey.is_closed && <SurveyClosedBadge />}
                    </span>
                    {!isPractice(survey) && (
                      <span className="mt-1 block text-xs text-slate-500">
                        <ExamDueText exam={survey} />
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {formatDateTime(survey.created_at)}
                    {survey.created_by_name && (
                      <span className="mt-0.5 block text-xs text-slate-500 [overflow-wrap:anywhere]">{survey.created_by_name}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-1.5 text-right">
                    {canEvaluate(survey) && (
                      <Button onClick={() => evaluate(survey)} className="mb-1 !px-3 !py-1.5 text-xs">
                        <Icon name="check" className="h-3.5 w-3.5" />
                        Đánh giá
                      </Button>
                    )}
                    <SurveyLockButton survey={survey} onClick={() => actions.toggleLock(survey)} />
                    {rowActions(survey)
                      .filter((action) => action.label !== "Đánh giá")
                      .map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        title={action.label}
                        aria-label={`${action.label} ${survey.code}`}
                        onClick={action.onClick}
                        className={`rounded-lg p-2 text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                          action.danger ? "hover:bg-red-50 hover:text-red-600" : "hover:bg-brand-50 hover:text-brand-700"
                        }`}
                      >
                        <Icon name={action.icon} className="h-4 w-4" />
                      </button>
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Điện thoại, máy tính bảng: chạm vào dòng để mở kỳ, thao tác khác nằm trong "⋯" */}
          <label className="flex min-h-[2.5rem] items-center gap-3 border-b border-slate-100 px-3 text-xs font-medium text-slate-500 xl:hidden">
            <SelectAllCheckbox
              checked={selection.allSelected}
              indeterminate={selection.partlySelected}
              onChange={selection.toggleAll}
              label="Chọn tất cả kỳ trong trang"
            />
            Chọn tất cả trong trang
          </label>
          <ul className="divide-y divide-slate-100 xl:hidden">
            {surveys.map((survey) => (
              <li
                key={survey.id}
                className={`flex items-start pr-1 ${
                  isPractice(survey) ? `${practiceRow} shadow-[inset_4px_0_0_#21408F]` : ""
                } ${selection.isSelected(survey) ? "!bg-brand-100/60" : ""}`}
              >
                <RowCheckbox
                  padded
                  checked={selection.isSelected(survey)}
                  onChange={() => selection.toggle(survey)}
                  label={`Chọn kỳ ${survey.code}`}
                />
                <div className="min-w-0 flex-1">
                  <Link
                    to={surveyPath(survey)}
                    className="block py-3 pl-1 pr-3 active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 sm:px-4"
                  >
                    <span className="block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{survey.name}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="tabular-nums">{survey.code}</span>
                      {isPractice(survey) && <ExamKindBadge kind="practice" />}
                      <ExamStatusBadge status={survey.status} />
                      {survey.is_closed && <SurveyClosedBadge />}
                      {!isPractice(survey) && <ExamDueText exam={survey} />}
                    </span>
                    {survey.categories.length > 0 && (
                      <span className="mt-1 block text-xs text-slate-500 [overflow-wrap:anywhere]">{categoryText(survey)}</span>
                    )}
                    <span className="mt-1 block text-xs text-slate-500">
                      <ExamsText survey={survey} /> · <PeopleText survey={survey} long /> · {configText(survey)}
                      {survey.created_by_name && ` · ${survey.created_by_name} tạo`}
                    </span>
                  </Link>
                  {/* Nút nằm dưới nội dung để chữ được dùng hết bề ngang */}
                  {canEvaluate(survey) && (
                    <Button onClick={() => evaluate(survey)} className="mb-3 ml-1 sm:ml-4">
                      <Icon name="check" className="h-4 w-4" />
                      Đánh giá
                    </Button>
                  )}
                </div>
                <span className="flex shrink-0 items-center pt-1">
                  <SurveyLockButton
                    survey={survey}
                    onClick={() => actions.toggleLock(survey)}
                    className="flex h-10 w-10 items-center justify-center"
                  />
                  <ActionMenu title={survey.name} items={rowActions(survey)} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {data && data.total > 0 && (
        <Pagination
          page={page}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          total={data.total}
          onPageChange={(p) => updateParams({ [P.page]: p === 1 ? undefined : p })}
          onPageSizeChange={(size) =>
            updateParams({ [P.size]: size === PAGE_SIZE_OPTIONS[0] ? undefined : size, [P.page]: undefined })
          }
        />
      )}

      {creating === "kind" && (
        <ExamKindModal
          onTheory={() => setCreating("theory")}
          onPractice={() => navigate("/training/practice/new")}
          onClose={() => setCreating(null)}
        />
      )}
      {creating === "theory" && (
        <SurveyExamsModal
          onClose={() => setCreating(null)}
          onDone={(result) => navigate(`/training/surveys/${result.survey.id}`)}
        />
      )}
      {bulkDialog && (
        <ConfirmDialog
          tone={bulkDialog === "delete" ? "danger" : "brand"}
          title={
            bulkDialog === "publish"
              ? `Công khai ${drafts.length} kỳ?`
              : bulkDialog === "draft"
                ? `Chuyển ${published.length} kỳ về nháp?`
                : `Xóa ${selected.length} kỳ khảo sát?`
          }
          message={
            bulkDialog === "publish"
              ? "Người thi thấy kỳ ngay sau khi công khai. Kỳ nào chưa đủ điều kiện (chưa có đề sẵn sàng, chưa chọn người thi, đã quá hạn...) sẽ được bỏ qua và báo lý do."
              : bulkDialog === "draft"
                ? "Người thi không thấy các kỳ này nữa cho tới khi công khai lại. Kết quả đã thi vẫn còn nguyên."
                : "Các kỳ cùng đề bên trong chuyển vào Lưu trữ, người thi không thấy nữa. Ai đang làm dở vẫn được làm nốt, kết quả đã thi còn nguyên."
          }
          confirmLabel={bulkDialog === "publish" ? "Công khai" : bulkDialog === "draft" ? "Về nháp" : "Xóa"}
          loading={bulkMutation.isPending}
          onConfirm={() => bulkMutation.mutate(bulkJobs[bulkDialog])}
          onCancel={() => setBulkDialog(null)}
        />
      )}
      {actions.dialogs}
    </section>
  );
}
