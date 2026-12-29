import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";

import {
  bulkDeleteQuestions,
  bulkUpdateQuestions,
  createQuestionCategory,
  deleteQuestion,
  deleteQuestionCategory,
  listQuestionCategories,
  listQuestions,
  renameQuestionCategory,
} from "@/api/training";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { BulkActionBar, BulkButton } from "@/components/ui/BulkActionBar";
import { Button } from "@/components/ui/Button";
import { CategoryManagerModal } from "@/components/ui/CategoryManagerModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { RowCheckbox, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { reportBulk } from "@/features/training/bulkResult";
import { DifficultyBadge } from "@/features/training/components/DifficultyBadge";
import { QuestionBulkEditModal } from "@/features/training/components/QuestionBulkEditModal";
import { QuestionFormModal } from "@/features/training/components/QuestionFormModal";
import { QuestionImportModal } from "@/features/training/components/QuestionImportModal";
import { QuestionOptionList } from "@/features/training/components/QuestionOptionList";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRowSelection } from "@/hooks/useRowSelection";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  type BulkResult,
  type Question,
  type QuestionDifficulty,
  type QuestionType,
} from "@/types/training";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const CATEGORIES_KEY = ["question-categories"];

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const rowButton =
  "rounded-lg p-2 text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500";

/** Ngân hàng câu hỏi - chỉ người quản lý Đào tạo nội bộ (API cũng chặn) để không lộ câu hỏi. Bộ lọc / trang nằm trên URL. */
export function QuestionBankPage() {
  const canManage = useCanManageTraining();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Math.max(1, Math.floor(Number(searchParams.get("page"))) || 1);
  const pageSizeParam = Number(searchParams.get("page_size"));
  const pageSize = PAGE_SIZE_OPTIONS.includes(pageSizeParam) ? pageSizeParam : 20;
  const search = searchParams.get("search") ?? "";
  const categoryId = Math.floor(Number(searchParams.get("category"))) || undefined;
  const difficultyParam = searchParams.get("difficulty") as QuestionDifficulty | null;
  const difficulty = difficultyParam && QUESTION_DIFFICULTIES.includes(difficultyParam) ? difficultyParam : undefined;

  const typeParam = searchParams.get("type") as QuestionType | null;
  const type = typeParam && QUESTION_TYPES.includes(typeParam) ? typeParam : undefined;

  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [showFilters, setShowFilters] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [deleting, setDeleting] = useState<Question | null>(null);
  const [bulkDialog, setBulkDialog] = useState<"delete" | "category" | "difficulty" | null>(null);
  /** Câu đang mở xem đáp án */
  const [openId, setOpenId] = useState<number | null>(null);
  const toggleOpen = (id: number) => setOpenId((current) => (current === id ? null : id));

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
    queryKey: CATEGORIES_KEY,
    queryFn: listQuestionCategories,
    enabled: canManage,
  });

  const params = { search: search || undefined, category_id: categoryId, difficulty, type, page, page_size: pageSize };
  const { data, isLoading, isError } = useQuery({
    queryKey: ["questions", params],
    queryFn: () => listQuestions(params),
    enabled: canManage,
    placeholderData: (previous) => previous,
  });

  // Xóa câu cuối cùng của trang cuối -> lùi về trang còn dữ liệu
  const lastPage = data ? Math.max(1, Math.ceil(data.total / pageSize)) : page;
  useEffect(() => {
    if (page > lastPage) updateParams({ page: lastPage === 1 ? undefined : lastPage });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, lastPage]);

  const deleteMutation = useMutation({
    mutationFn: (question: Question) => deleteQuestion(question.id),
    onSuccess: () => toast.success("Đã xóa câu hỏi"),
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được câu hỏi. Vui lòng thử lại."),
    onSettled: () => {
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ["questions"] });
      queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
    },
  });

  const questions = data?.items ?? [];
  const selection = useRowSelection(questions, (q) => q.id);

  const bulkMutation = useMutation({
    mutationFn: (job: { run: () => Promise<BulkResult>; action: string }) => job.run(),
    onSuccess: (result, job) => {
      reportBulk(result, job.action, "câu hỏi");
      selection.clear();
      setBulkDialog(null);
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không thực hiện được. Vui lòng thử lại."),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["questions"] });
      queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
    },
  });
  const selectedIds = selection.selected.map((q) => q.id);

  if (!canManage) return <Navigate to="/training" replace />;

  const firstNumber = (page - 1) * pageSize + 1;
  const activeFilters = [categoryId, difficulty, type].filter(Boolean).length;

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
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6 sm:mt-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">Ngân hàng câu hỏi</h1>
            <p className="text-sm text-slate-500 sm:mt-1">{data ? `${data.total} câu hỏi` : "Đang tải..."}</p>
          </div>
          <div className="flex shrink-0 gap-2 sm:hidden">
            <Button onClick={() => setCreating(true)} aria-label="Thêm câu hỏi" className="!px-3">
              <Icon name="plus" className="h-4 w-4" />
              Thêm
            </Button>
            <ActionMenu
              variant="outline"
              title="Ngân hàng câu hỏi"
              items={[
                { icon: "upload", label: "Nhập từ file", onClick: () => setShowImport(true) },
                { icon: "folder", label: "Danh mục", onClick: () => setShowCategories(true) },
              ]}
            />
          </div>
          <div className="hidden flex-wrap justify-end gap-2 sm:flex">
            <Button variant="secondary" onClick={() => setShowCategories(true)}>
              <Icon name="folder" className="h-4 w-4" />
              Danh mục
            </Button>
            <Button variant="secondary" onClick={() => setShowImport(true)}>
              <Icon name="upload" className="h-4 w-4" />
              Nhập từ file
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Icon name="plus" className="h-4 w-4" />
              Thêm câu hỏi
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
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
                  placeholder="Tìm theo mã, nội dung"
                  aria-label="Tìm theo mã, nội dung câu hỏi"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                />
              </div>
              <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
            </div>
            <div className={filterPanelClass(showFilters)}>
              <select
                value={type ?? ""}
                onChange={(e) => updateParams({ type: e.target.value, page: undefined })}
                aria-label="Lọc theo loại câu hỏi"
                className={`${selectClass} sm:w-40`}
              >
                <option value="">Tất cả loại</option>
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <select
                value={categoryId ?? ""}
                onChange={(e) => updateParams({ category: e.target.value, page: undefined })}
                aria-label="Lọc theo danh mục"
                className={`${selectClass} sm:w-52`}
              >
                <option value="">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={difficulty ?? ""}
                onChange={(e) => updateParams({ difficulty: e.target.value, page: undefined })}
                aria-label="Lọc theo độ khó"
                className={`${selectClass} sm:w-44`}
              >
                <option value="">Tất cả độ khó</option>
                {QUESTION_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {QUESTION_DIFFICULTY_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <BulkActionBar count={selection.selected.length} noun="câu hỏi" onClear={selection.clear}>
            <BulkButton icon="folder" label="Đổi danh mục" onClick={() => setBulkDialog("category")} />
            <BulkButton icon="chart" label="Đổi độ khó" onClick={() => setBulkDialog("difficulty")} />
            <BulkButton icon="trash" label="Xóa" danger onClick={() => setBulkDialog("delete")} />
          </BulkActionBar>

          {isError && (
            <p className="px-4 py-10 text-center text-sm text-red-600">
              Không tải được danh sách câu hỏi. Vui lòng tải lại trang.
            </p>
          )}
          {isLoading && <p className="px-4 py-10 text-center text-sm text-slate-400">Đang tải...</p>}
          {!isError && data?.total === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-400">
              {search || activeFilters
                ? "Không tìm thấy câu hỏi phù hợp."
                : "Chưa có câu hỏi nào. Bấm Thêm câu hỏi hoặc Nhập từ file để bắt đầu."}
            </p>
          )}

          {questions.length > 0 && (
            <>
              <table className="hidden w-full text-left text-sm lg:table">
                <thead className="bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="w-10 py-3 pl-4 pr-0">
                      <SelectAllCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.partlySelected}
                        onChange={selection.toggleAll}
                        label="Chọn tất cả câu hỏi trong trang"
                      />
                    </th>
                    <th className="w-16 px-4 py-3 text-center">STT</th>
                    <th className="w-24 px-4 py-3">Mã</th>
                    <th className="px-4 py-3">Nội dung</th>
                    <th className="w-32 px-4 py-3">Loại</th>
                    <th className="w-48 px-4 py-3">Danh mục</th>
                    <th className="w-32 px-4 py-3">Độ khó</th>
                    <th className="w-28 px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {questions.map((question, index) => (
                    <tr
                      key={question.id}
                      className={`align-top ${selection.isSelected(question) ? "bg-brand-50/60" : "hover:bg-brand-50/40"}`}
                    >
                      <td className="py-3.5 pl-4 pr-0">
                        <RowCheckbox
                          checked={selection.isSelected(question)}
                          onChange={() => selection.toggle(question)}
                          label={`Chọn câu hỏi ${question.code}`}
                        />
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-slate-500">{firstNumber + index}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">{question.code}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleOpen(question.id)}
                          aria-expanded={openId === question.id}
                          title={openId === question.id ? "Thu gọn" : "Xem đáp án"}
                          className="block w-full whitespace-pre-line rounded text-left text-slate-900 [overflow-wrap:anywhere] hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          {question.content}
                        </button>
                        {openId === question.id && <QuestionOptionList options={question.options} />}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{QUESTION_TYPE_LABELS[question.type]}</td>
                      <td className="px-4 py-3 text-slate-600 [overflow-wrap:anywhere]">{question.category.name}</td>
                      <td className="px-4 py-3">
                        <DifficultyBadge difficulty={question.difficulty} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-1.5 text-right">
                        <button
                          type="button"
                          title="Sửa"
                          aria-label={`Sửa câu hỏi ${question.code}`}
                          onClick={() => setEditing(question)}
                          className={`${rowButton} hover:bg-brand-50 hover:text-brand-700`}
                        >
                          <Icon name="edit" className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Xóa"
                          aria-label={`Xóa câu hỏi ${question.code}`}
                          onClick={() => setDeleting(question)}
                          className={`${rowButton} hover:bg-red-50 hover:text-red-600`}
                        >
                          <Icon name="trash" className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Điện thoại, máy tính bảng: chạm vào dòng để xem đáp án, sửa / xóa nằm trong "⋯" */}
              <label className="flex min-h-[2.5rem] items-center gap-3 border-b border-slate-100 px-3 text-xs font-medium text-slate-500 lg:hidden">
                <SelectAllCheckbox
                  checked={selection.allSelected}
                  indeterminate={selection.partlySelected}
                  onChange={selection.toggleAll}
                  label="Chọn tất cả câu hỏi trong trang"
                />
                Chọn tất cả trong trang
              </label>
              <ul className="divide-y divide-slate-100 lg:hidden">
                {questions.map((question, index) => (
                  <li
                    key={question.id}
                    className={`flex items-start gap-1 pr-1 ${selection.isSelected(question) ? "bg-brand-50/60" : ""}`}
                  >
                    <RowCheckbox
                      padded
                      checked={selection.isSelected(question)}
                      onChange={() => selection.toggle(question)}
                      label={`Chọn câu hỏi ${question.code}`}
                    />
                    <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleOpen(question.id)}
                      aria-expanded={openId === question.id}
                      className="flex w-full gap-2 py-3 pl-1 pr-3 text-left active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
                    >
                      <span className="w-6 shrink-0 text-sm tabular-nums text-slate-400">{firstNumber + index}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block whitespace-pre-line text-sm text-slate-900 [overflow-wrap:anywhere]">
                          {question.content}
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span className="tabular-nums">{question.code}</span>
                          <DifficultyBadge difficulty={question.difficulty} />
                          <span>{QUESTION_TYPE_LABELS[question.type]}</span>
                          <span className="min-w-0 max-w-full truncate">{question.category.name}</span>
                        </span>
                      </span>
                    </button>
                    {openId === question.id && (
                      <div className="pb-3 pl-7 pr-1">
                        <QuestionOptionList options={question.options} />
                      </div>
                    )}
                    </div>
                    <span className="pt-1">
                      <ActionMenu
                        title={`Câu hỏi ${question.code}`}
                        items={[
                          { icon: "edit", label: "Sửa", onClick: () => setEditing(question) },
                          { icon: "trash", label: "Xóa", danger: true, onClick: () => setDeleting(question) },
                        ]}
                      />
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
        </div>
      </div>

      {(creating || editing) && (
        <QuestionFormModal
          question={editing ?? undefined}
          categories={categories}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
      {showImport && <QuestionImportModal onClose={() => setShowImport(false)} />}
      {showCategories && (
        <CategoryManagerModal
          title="Danh mục câu hỏi"
          itemLabel="câu hỏi"
          placeholder="Tên danh mục mới"
          queryKey={CATEGORIES_KEY}
          invalidateKeys={[["questions"]]}
          load={listQuestionCategories}
          getCount={(category) => category.question_count}
          create={createQuestionCategory}
          rename={renameQuestionCategory}
          remove={deleteQuestionCategory}
          onClose={() => setShowCategories(false)}
        />
      )}
      {(bulkDialog === "category" || bulkDialog === "difficulty") && (
        <QuestionBulkEditModal
          mode={bulkDialog}
          count={selectedIds.length}
          categories={categories}
          saving={bulkMutation.isPending}
          onSave={(value) =>
            bulkMutation.mutate({ run: () => bulkUpdateQuestions({ ids: selectedIds, ...value }), action: "cập nhật" })
          }
          onClose={() => setBulkDialog(null)}
        />
      )}
      {bulkDialog === "delete" && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa ${selectedIds.length} câu hỏi?`}
          message={
            <>
              Các câu hỏi đã chọn sẽ mất vĩnh viễn, không khôi phục được. Đề thi đã tạo vẫn giữ bản chép của câu hỏi nên
              không bị ảnh hưởng.
            </>
          }
          confirmLabel={`Xóa ${selectedIds.length} câu`}
          confirmPhrase="XÓA"
          loading={bulkMutation.isPending}
          onConfirm={() => bulkMutation.mutate({ run: () => bulkDeleteQuestions(selectedIds), action: "xóa" })}
          onCancel={() => setBulkDialog(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa câu hỏi ${deleting.code}?`}
          message={
            <>
              <span className="line-clamp-3 font-medium text-slate-700 [overflow-wrap:anywhere]">{deleting.content}</span>
              <span className="mt-1 block">Câu hỏi sẽ mất vĩnh viễn, không khôi phục được.</span>
            </>
          }
          confirmLabel="Xóa"
          confirmPhrase="XÓA"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </PageShell>
  );
}
