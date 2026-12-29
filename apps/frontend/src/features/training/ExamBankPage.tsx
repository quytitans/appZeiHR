import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";

import {
  bulkArchiveExams,
  EXAM_ARCHIVE_INFO_KEY,
  EXAMS_KEY,
  listExams,
  MY_EXAMS_KEY,
  SURVEYS_KEY,
} from "@/api/exams";
import { listQuestionCategories } from "@/api/training";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { DateInput } from "@/components/ui/DateInput";
import { BulkActionBar, BulkButton } from "@/components/ui/BulkActionBar";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { RowCheckbox, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { formatDateTime } from "@/features/documents/format";
import { reportBulk } from "@/features/training/bulkResult";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { SurveyTable } from "@/features/training/components/SurveyTable";
import {
  ALL_DATES,
  currentMonth,
  dateParamValue,
  isCurrentMonth,
  rangeText,
  readDateParam,
} from "@/features/training/monthRange";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useExamActions } from "@/features/training/useExamActions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRowSelection } from "@/hooks/useRowSelection";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  EXAM_KIND_LABELS,
  EXAM_KINDS,
  formatPoints,
  type ExamKind,
  type ExamSummary,
} from "@/types/exam";
import { QUESTION_DIFFICULTIES, QUESTION_DIFFICULTY_LABELS } from "@/types/training";

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50];

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

/** "5 Dễ · 3 Trung bình", bỏ độ khó không có câu nào */
const difficultyText = (exam: ExamSummary) =>
  QUESTION_DIFFICULTIES.filter((d) => exam.difficulty_counts[d])
    .map((d) => `${exam.difficulty_counts[d]} ${QUESTION_DIFFICULTY_LABELS[d]}`)
    .join(" · ");

/** Đề thiếu câu so với yêu cầu thì hiện dạng "4/6 câu" */
function QuestionCount({ exam }: { exam: ExamSummary }) {
  if (exam.question_count >= exam.target_question_count) return <>{exam.question_count} câu</>;
  return (
    <span className="text-amber-700">
      {exam.question_count}/{exam.target_question_count} câu
    </span>
  );
}

function PointsText({ exam }: { exam: ExamSummary }) {
  if (exam.unscored_count === exam.question_count) return <span className="text-amber-700">Chưa đặt điểm</span>;
  return (
    <>
      {formatPoints(exam.total_points)} điểm
      {exam.unscored_count > 0 && <span className="text-amber-700"> (thiếu {exam.unscored_count} câu)</span>}
    </>
  );
}

/** Đề chưa đủ câu / đủ điểm thì chưa được giao cho người thi dù kỳ đang công khai */
function ReadyText({ exam }: { exam: ExamSummary }) {
  return exam.is_ready ? (
    <span className="text-slate-500">Sẵn sàng</span>
  ) : (
    <span className="text-amber-700">Chưa sẵn sàng</span>
  );
}

/** Link tới kỳ chứa đề, kèm trạng thái của kỳ */
function SurveyLink({ exam }: { exam: ExamSummary }) {
  return (
    <Link
      to={`/training/surveys/${exam.survey.id}`}
      title={exam.survey.name}
      className="rounded font-medium tabular-nums text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      {exam.survey.code}
    </Link>
  );
}

/** Khảo sát đánh giá nội bộ: bảng Kỳ khảo sát + bảng đề thi - chỉ người quản lý Đào tạo nội bộ (API cũng chặn) vì đề có sẵn đáp án. Bộ lọc / trang nằm trên URL. */
export function ExamBankPage() {
  const canManage = useCanManageTraining();
  const [searchParams, setSearchParams] = useSearchParams();
  const actions = useExamActions();

  const page = Math.max(1, Math.floor(Number(searchParams.get("page"))) || 1);
  const pageSizeParam = Number(searchParams.get("page_size"));
  const pageSize = PAGE_SIZE_OPTIONS.includes(pageSizeParam) ? pageSizeParam : 20;
  const search = searchParams.get("search") ?? "";
  const categoryId = Math.floor(Number(searchParams.get("category"))) || undefined;

  const kindParam = searchParams.get("kind") as ExamKind | null;
  const kind = kindParam && EXAM_KINDS.includes(kindParam) ? kindParam : undefined;
  // Mặc định: đề tạo trong tháng hiện tại (user chốt)
  const month = currentMonth();
  const createdFrom = readDateParam(searchParams.get("from"), month.from);
  const createdTo = readDateParam(searchParams.get("to"), month.to);
  const range = rangeText(createdFrom, createdTo);
  const activeFilters = [categoryId, kind, createdFrom, createdTo].filter(Boolean).length;

  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [showFilters, setShowFilters] = useState(false);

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
    if (debouncedSearch !== search) updateParams({ search: debouncedSearch, page: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { data: categories = [] } = useQuery({
    queryKey: ["question-categories"],
    queryFn: listQuestionCategories,
    enabled: canManage,
  });
  const params = {
    search: search || undefined,
    category_id: categoryId,
    kind,
    created_from: createdFrom || undefined,
    created_to: createdTo || undefined,
    page,
    page_size: pageSize,
  };
  const { data, isLoading, isError } = useQuery({
    queryKey: [...EXAMS_KEY, params],
    queryFn: () => listExams(params),
    enabled: canManage,
    placeholderData: (previous) => previous,
  });

  // Xóa đề cuối cùng của trang cuối -> lùi về trang còn dữ liệu
  const lastPage = data ? Math.max(1, Math.ceil(data.total / pageSize)) : page;
  useEffect(() => {
    if (page > lastPage) updateParams({ page: lastPage === 1 ? undefined : lastPage });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, lastPage]);

  const exams = data?.items ?? [];
  const queryClient = useQueryClient();
  const selection = useRowSelection(exams, (exam) => exam.id);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const bulkDelete = useMutation({
    mutationFn: () => bulkArchiveExams(selection.selected.map((exam) => exam.id)),
    onSuccess: (result) => {
      reportBulk(result, "chuyển vào Lưu trữ", "đề");
      selection.clear();
      setConfirmBulkDelete(false);
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được các đề đã chọn. Vui lòng thử lại."),
    onSettled: () => {
      for (const key of [EXAMS_KEY, SURVEYS_KEY, EXAM_ARCHIVE_INFO_KEY, MY_EXAMS_KEY])
        queryClient.invalidateQueries({ queryKey: key });
      // Trang chi tiết kỳ đang mở ở tab khác cũng phải thấy số đề mới
      queryClient.invalidateQueries({ queryKey: ["exam-survey"] });
    },
  });

  if (!canManage) return <Navigate to="/training" replace />;

  const firstNumber = (page - 1) * pageSize + 1;
  const rowActions = (exam: ExamSummary): { icon: IconName; label: string; onClick: () => void; danger?: boolean }[] => [
    { icon: "copy", label: "Nhân bản", onClick: () => actions.clone(exam) },
    { icon: "trash", label: "Xóa", danger: true, onClick: () => actions.remove(exam) },
  ];

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to="/training"
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          Đào tạo nội bộ
        </Link>
        <div className="mb-4 sm:mb-6 sm:mt-2">
          <h1 className="text-xl font-bold text-slate-900">Khảo sát đánh giá nội bộ</h1>
          <p className="text-sm text-slate-500 sm:mt-1">
            Kỳ lý thuyết gồm các đề, mỗi lượt thi nhận ngẫu nhiên 1 đề sẵn sàng. Kỳ thực hành (dòng tô màu) chấm theo checklist tiêu chí.
          </p>
        </div>

        <SurveyTable />

        <section aria-labelledby="exam-table-title" className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm sm:mt-6">
          <div className="px-3 pt-3 sm:px-4 sm:pt-4">
            <h2 id="exam-table-title" className="font-semibold text-slate-900">
              Đề thi
            </h2>
            <p className="text-sm text-slate-500">
              {data ? `${data.total} đề` : "Đang tải..."}
              {range && ` · tạo ${range}`} · Thêm đề trong từng kỳ khảo sát
            </p>
          </div>
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:flex-wrap sm:gap-3 sm:p-4">
            <div className="flex gap-2 sm:contents">
              <div className="relative w-full sm:max-w-sm">
                <Icon
                  name="search"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  maxLength={200}
                  placeholder="Tìm theo mã, tên đề thi"
                  aria-label="Tìm theo mã, tên đề thi"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                />
              </div>
              <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
            </div>
            <div className={filterPanelClass(showFilters)}>
              <select
                value={kind ?? ""}
                onChange={(e) => updateParams({ kind: e.target.value, page: undefined })}
                aria-label="Lọc theo loại đề"
                className={`${selectClass} sm:w-40`}
              >
                <option value="">Tất cả loại đề</option>
                {EXAM_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {EXAM_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
              <select
                value={categoryId ?? ""}
                onChange={(e) => updateParams({ category: e.target.value, page: undefined })}
                aria-label="Lọc theo danh mục"
                className={`${selectClass} sm:w-56`}
              >
                <option value="">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <DateInput
                label="Tạo từ ngày"
                placeholder="Tạo từ ngày"
                value={createdFrom}
                onChange={(value) => updateParams({ from: dateParamValue(value), page: undefined })}
                max={createdTo || undefined}
                className="sm:w-44"
                inputClassName="py-2"
              />
              <DateInput
                label="Tạo đến ngày"
                placeholder="Đến ngày"
                value={createdTo}
                onChange={(value) => updateParams({ to: dateParamValue(value), page: undefined })}
                min={createdFrom || undefined}
                className="sm:w-44"
                inputClassName="py-2"
              />
              {!isCurrentMonth(createdFrom, createdTo) && (
                <button
                  type="button"
                  onClick={() => updateParams({ from: undefined, to: undefined, page: undefined })}
                  className="min-h-[2.5rem] rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 max-sm:justify-self-start"
                >
                  Tháng này
                </button>
              )}
              {activeFilters > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    updateParams({ from: ALL_DATES, to: ALL_DATES, kind: undefined, category: undefined, page: undefined })
                  }
                  className="min-h-[2.5rem] rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 max-sm:justify-self-start"
                >
                  Bỏ lọc
                </button>
              )}
            </div>
          </div>

          <BulkActionBar count={selection.selected.length} noun="đề" onClear={selection.clear}>
            <BulkButton icon="trash" label="Xóa" danger onClick={() => setConfirmBulkDelete(true)} />
          </BulkActionBar>

          {isError && (
            <p className="px-4 py-10 text-center text-sm text-red-600">
              Không tải được danh sách đề thi. Vui lòng tải lại trang.
            </p>
          )}
          {isLoading && <p className="px-4 py-10 text-center text-sm text-slate-400">Đang tải...</p>}
          {!isError && data?.total === 0 && (
            <div className="px-4 py-10 text-center text-sm text-slate-400">
              {search || activeFilters
                ? range
                  ? `Không có đề thi nào tạo ${range} khớp bộ lọc.`
                  : "Không tìm thấy đề thi phù hợp."
                : "Chưa có đề thi nào. Đề được tạo cùng kỳ khảo sát, hoặc bấm Thêm đề trong 1 kỳ."}
              {range && (
                <button
                  type="button"
                  onClick={() => updateParams({ from: ALL_DATES, to: ALL_DATES, page: undefined })}
                  className="mx-auto mt-2 block min-h-[2.5rem] rounded-lg px-3 font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  Xem tất cả thời gian
                </button>
              )}
            </div>
          )}

          {exams.length > 0 && (
            <>
              <table className="hidden w-full text-left text-sm xl:table">
                <thead className="bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="w-10 py-3 pl-4 pr-0">
                      <SelectAllCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.partlySelected}
                        onChange={selection.toggleAll}
                        label="Chọn tất cả đề trong trang"
                      />
                    </th>
                    <th className="w-14 px-4 py-3 text-center">STT</th>
                    <th className="w-24 px-3 py-3">Mã</th>
                    <th className="px-3 py-3">Tên đề thi</th>
                    <th className="w-44 px-3 py-3">Số câu</th>
                    <th className="w-28 px-3 py-3">Điểm</th>
                    <th className="w-40 px-3 py-3">Kỳ khảo sát</th>
                    <th className="w-28 px-3 py-3">Ngày tạo</th>
                    <th className="w-24 px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exams.map((exam, index) => (
                    <tr
                      key={exam.id}
                      className={`align-top ${selection.isSelected(exam) ? "bg-brand-50/60" : "hover:bg-brand-50/40"}`}
                    >
                      <td className="py-3.5 pl-4 pr-0">
                        <RowCheckbox
                          checked={selection.isSelected(exam)}
                          onChange={() => selection.toggle(exam)}
                          label={`Chọn đề ${exam.code}`}
                        />
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-slate-500">{firstNumber + index}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-600">
                        <span className="mb-1 block">{exam.code}</span>
                        <ExamKindBadge kind={exam.kind} />
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          to={`/training/exams/${exam.id}`}
                          className="rounded font-medium text-slate-900 [overflow-wrap:anywhere] hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          {exam.name}
                        </Link>
                        <span className="mt-0.5 block text-xs text-slate-500 [overflow-wrap:anywhere]">
                          {exam.category.name}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        <QuestionCount exam={exam} />
                        <span className="mt-0.5 block text-xs text-slate-500">{difficultyText(exam)}</span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        <PointsText exam={exam} />
                        <span className="mt-0.5 block text-xs">
                          <ReadyText exam={exam} />
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <SurveyLink exam={exam} />
                          <ExamStatusBadge status={exam.survey.status} />
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500" title={exam.survey.name}>
                          {exam.survey.name}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{formatDateTime(exam.created_at)}</td>
                      <td className="whitespace-nowrap px-4 py-1.5 text-right">
                        {rowActions(exam).map((action) => (
                          <button
                            key={action.label}
                            type="button"
                            title={action.label}
                            aria-label={`${action.label} ${exam.code}`}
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

              {/* Điện thoại, máy tính bảng: chạm vào dòng để mở đề, thao tác khác nằm trong "⋯" */}
              <label className="flex min-h-[2.5rem] items-center gap-3 border-b border-slate-100 px-3 text-xs font-medium text-slate-500 xl:hidden">
                <SelectAllCheckbox
                  checked={selection.allSelected}
                  indeterminate={selection.partlySelected}
                  onChange={selection.toggleAll}
                  label="Chọn tất cả đề trong trang"
                />
                Chọn tất cả trong trang
              </label>
              <ul className="divide-y divide-slate-100 xl:hidden">
                {exams.map((exam) => (
                  <li
                    key={exam.id}
                    className={`flex items-start pr-1 ${selection.isSelected(exam) ? "bg-brand-50/60" : ""}`}
                  >
                    <RowCheckbox
                      padded
                      checked={selection.isSelected(exam)}
                      onChange={() => selection.toggle(exam)}
                      label={`Chọn đề ${exam.code}`}
                    />
                    <Link
                      to={`/training/exams/${exam.id}`}
                      className="min-w-0 flex-1 py-3 pl-1 pr-3 active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 sm:px-4"
                    >
                      <span className="block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{exam.name}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="tabular-nums">{exam.code}</span>
                        <ExamKindBadge kind={exam.kind} />
                        <span className="tabular-nums">Kỳ {exam.survey.code}</span>
                        <span className="min-w-0 max-w-full truncate">{exam.category.name}</span>
                      </span>
                      <span className="mt-1 block text-xs text-slate-500">
                        <QuestionCount exam={exam} /> · <PointsText exam={exam} /> · <ReadyText exam={exam} />
                      </span>
                    </Link>
                    <span className="pt-1">
                      <ActionMenu title={exam.name} items={rowActions(exam)} />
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
              onPageChange={(p) => updateParams({ page: p === 1 ? undefined : p })}
              onPageSizeChange={(size) => updateParams({ page_size: size, page: undefined })}
            />
          )}
        </section>
      </div>

      {confirmBulkDelete && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa ${selection.selected.length} đề thi?`}
          message="Các đề chuyển vào Lưu trữ, không còn được giao cho người thi. Ai đang làm dở vẫn được làm nốt, kết quả đã thi còn nguyên. Kỳ đang công khai luôn được giữ lại ít nhất 1 đề đủ điều kiện, đề đó sẽ được bỏ qua và báo lý do."
          confirmLabel="Xóa"
          loading={bulkDelete.isPending}
          onConfirm={() => bulkDelete.mutate()}
          onCancel={() => setConfirmBulkDelete(false)}
        />
      )}
      {actions.dialogs}
    </PageShell>
  );
}
