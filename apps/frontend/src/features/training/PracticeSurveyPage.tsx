import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { EXAM_RESULTS_KEY, SURVEYS_KEY } from "@/api/exams";
import {
  createPractice,
  createPracticeCategory,
  deletePracticeCategory,
  getPractice,
  listPracticeCategories,
  practiceKey,
  PRACTICE_CATEGORIES_KEY,
  renamePracticeCategory,
  updatePractice,
} from "@/api/practice";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { ManagedCategorySelect } from "@/components/ui/ManagedCategorySelect";
import { formatDateTime } from "@/features/documents/format";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { SurveyClosedBadge, SurveyClosedNotice } from "@/features/training/components/SurveyLock";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useSurveyActions } from "@/features/training/useSurveyActions";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import {
  DEFAULT_PASS_PERCENT,
  digitsOnly,
  EXAM_LIMITS,
  EXAM_STATUS_LABELS,
  EXAM_STATUSES,
  formatPoints,
  passPercentError,
  type ExamStatus,
} from "@/types/exam";
import { PRACTICE_LIMITS, type PracticeDetail, type PracticeInput } from "@/types/practice";

interface CriterionDraft {
  /** Khóa riêng trên màn hình (tiêu chí mới chưa có id) */
  key: string;
  id?: number;
  content: string;
  points: string;
}

let nextKey = 0;
const newKey = () => `new-${++nextKey}`;
const blankCriterion = (): CriterionDraft => ({ key: newKey(), content: "", points: "" });

/** Ô điểm: nhận cả "0,5" và "0.5". null = trống, undefined = sai */
function parsePoints(text: string): number | null | undefined {
  const value = text.trim().replace(",", ".");
  if (!value) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const points = Number(value);
  return points > 0 && points <= EXAM_LIMITS.points ? points : undefined;
}
const pointsText = (points: number) => String(points).replace(".", ",");

const fieldClass = (invalid: boolean) =>
  `w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;

/** /training/practice/new: tạo kỳ đánh giá thực hành · /training/practice/:surveyId: cấu hình kỳ đã có */
export function PracticeSurveyPage() {
  const canManage = useCanManageTraining();
  const param = useParams().surveyId;
  const surveyId = param ? Number(param) : null;

  const { data, isLoading, error } = useQuery({
    queryKey: practiceKey(surveyId ?? 0),
    queryFn: () => getPractice(surveyId!),
    enabled: canManage && surveyId !== null && Number.isInteger(surveyId),
  });

  if (!canManage) return <Navigate to="/training" replace />;

  return (
    <PageShell>
      <div className="mx-auto max-w-4xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to={data?.archived_at ? "/training/exams/archive" : "/training/exams"}
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          {data?.archived_at ? "Lưu trữ" : "Khảo sát đánh giá nội bộ"}
        </Link>
        {surveyId === null ? (
          <PracticeForm key="new" />
        ) : isLoading ? (
          <p className="py-16 text-center text-sm text-slate-400">Đang tải...</p>
        ) : !data ? (
          <p className="py-16 text-center text-sm text-red-600">
            {getErrorDetail(error) ?? "Không tải được kỳ đánh giá. Vui lòng tải lại trang."}
          </p>
        ) : (
          <PracticeForm key={data.id} practice={data} />
        )}
      </div>
    </PageShell>
  );
}

function PracticeForm({ practice }: { practice?: PracticeDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((state) => !!state.user && ACCESS_ADMIN_ROLES.includes(state.user.role));
  const creating = !practice;
  const archived = !!practice?.archived_at;
  /** Đã có lượt chấm: khóa tiêu chí, điểm, % đạt */
  const locked = !!practice?.is_locked;
  const readOnly = archived;
  const actions = useSurveyActions({ onDeleted: () => navigate("/training/exams", { replace: true }) });

  const initial = useMemo(
    () => ({
      name: practice?.name ?? "",
      categoryId: practice?.category ? String(practice.category.id) : "",
      pass: String(practice?.pass_percent ?? DEFAULT_PASS_PERCENT),
      criteria: practice
        ? practice.criteria.map((c) => ({ key: `id-${c.id}`, id: c.id, content: c.content, points: pointsText(c.points) }))
        : [blankCriterion(), blankCriterion(), blankCriterion()],
    }),
    [practice],
  );
  const [name, setName] = useState(initial.name);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [pass, setPass] = useState(initial.pass);
  const [criteria, setCriteria] = useState<CriterionDraft[]>(initial.criteria);
  const [submitted, setSubmitted] = useState(false);
  const listEnd = useRef<HTMLDivElement>(null);

  const rows = criteria.map((c) => ({ ...c, value: parsePoints(c.points) }));
  const total = rows.reduce((sum, r) => sum + Math.round((r.value ?? 0) * 100), 0) / 100;
  const filled = rows.filter((r) => r.content.trim() || r.points.trim());
  const errors = {
    name: !name.trim()
      ? "Vui lòng nhập tên kỳ đánh giá"
      : name.trim().length > EXAM_LIMITS.name
        ? `Tên tối đa ${EXAM_LIMITS.name} ký tự`
        : null,
    category: categoryId ? null : "Vui lòng chọn danh mục",
    pass: passPercentError(pass),
    criteria: filled.length === 0 ? "Cần ít nhất 1 tiêu chí" : null,
  };
  const rowError = (r: (typeof rows)[number]) => {
    if (!r.content.trim() && !r.points.trim()) return null; // dòng trống: bỏ qua khi lưu
    if (!r.content.trim()) return "Nhập nội dung tiêu chí";
    if (r.value === null) return "Nhập điểm";
    if (r.value === undefined) return `Điểm lớn hơn 0, tối đa ${EXAM_LIMITS.points}, 2 số lẻ`;
    return null;
  };
  const allErrors = [
    errors.name,
    errors.category,
    errors.pass && `Đạt từ: ${errors.pass}`,
    errors.criteria,
    ...rows.map((r, i) => rowError(r) && `Tiêu chí ${i + 1}: ${rowError(r)}`),
  ].filter((e): e is string => !!e);

  const payload = (status: ExamStatus): PracticeInput => ({
    name: name.trim(),
    category_id: Number(categoryId),
    pass_percent: Number(pass),
    status,
    criteria: filled.map((r) => ({ ...(r.id ? { id: r.id } : {}), content: r.content.trim(), points: r.value as number })),
  });
  const current = JSON.stringify({ name: name.trim(), categoryId, pass, c: filled.map((r) => [r.id, r.content.trim(), r.value]) });
  const saved = JSON.stringify({
    name: initial.name,
    categoryId: initial.categoryId,
    pass: initial.pass,
    c: initial.criteria.map((r) => [r.id, r.content, parsePoints(r.points)]),
  });
  const dirty = !readOnly && (creating ? current !== saved && filled.length > 0 : current !== saved);

  useEffect(() => {
    if (!dirty) return;
    const confirmLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [dirty]);

  const mutation = useMutation({
    mutationFn: (status: ExamStatus) =>
      practice ? updatePractice(practice.id, payload(status)) : createPractice(payload(status)),
    onSuccess: (result, status) => {
      queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
      queryClient.invalidateQueries({ queryKey: EXAM_RESULTS_KEY });
      queryClient.setQueryData(practiceKey(result.id), result);
      if (creating) {
        toast.success(`Đã tạo kỳ ${result.code}${status === "published" ? " và công khai" : ""}`);
        navigate(`/training/practice/${result.id}`, { replace: true });
      } else {
        toast.success(
          status === practice.status
            ? "Đã lưu kỳ đánh giá"
            : status === "published"
              ? "Đã công khai, bắt đầu đánh giá được"
              : "Đã chuyển về Bản nháp",
        );
      }
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không lưu được kỳ đánh giá. Vui lòng thử lại."),
  });

  function save(status: ExamStatus) {
    setSubmitted(true);
    if (allErrors.length) {
      toast.error(allErrors[0]);
      return;
    }
    if (!mutation.isPending) mutation.mutate(status);
  }

  function updateRow(key: string, patch: Partial<CriterionDraft>) {
    setCriteria((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }
  function move(index: number, delta: number) {
    setCriteria((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
  }
  function addRow() {
    setCriteria((list) => [...list, blankCriterion()]);
    requestAnimationFrame(() => {
      listEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const inputs = document.querySelectorAll<HTMLTextAreaElement>("[data-criterion-content]");
      inputs[inputs.length - 1]?.focus();
    });
  }

  const passPoints = errors.pass ? null : (total * Number(pass)) / 100;
  const canEvaluate = !!practice && practice.status === "published" && !archived && !practice.is_closed;
  const criteriaLocked = locked || readOnly;

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3 sm:mb-6 sm:mt-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 [overflow-wrap:anywhere]">
            {practice ? practice.name : "Tạo kỳ đánh giá thực hành"}
          </h1>
          {practice ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-slate-500">
              <span className="font-medium tabular-nums text-slate-600">{practice.code}</span>
              <ExamKindBadge kind="practice" />
              <ExamStatusBadge status={practice.status} />
              {practice.is_closed && <SurveyClosedBadge />}
              <span>{practice.evaluation_count} lượt đánh giá</span>
              {practice.published_at && (
                <>
                  <span aria-hidden className="text-slate-300">
                    •
                  </span>
                  <span>Công khai {formatDateTime(practice.published_at)}</span>
                </>
              )}
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-500">
              Lập checklist tiêu chí, mỗi tiêu chí đạt được bao nhiêu điểm và bao nhiêu % tổng điểm là đạt.
            </p>
          )}
        </div>
        {practice &&
          (archived ? (
            isAdmin && (
              <Button onClick={() => actions.restore(practice)} className="shrink-0">
                <Icon name="refresh" className="h-4 w-4" />
                Khôi phục
              </Button>
            )
          ) : (
            <div className="flex shrink-0 gap-2">
              {canEvaluate && (
                <Button onClick={() => navigate(`/training/practice/${practice.id}/evaluate`)} className="max-sm:hidden">
                  <Icon name="check" className="h-4 w-4" />
                  Đánh giá
                </Button>
              )}
              <ActionMenu
                variant="outline"
                title={practice.name}
                items={[
                  canEvaluate && {
                    icon: "check",
                    label: "Đánh giá",
                    onClick: () => navigate(`/training/practice/${practice.id}/evaluate`),
                  },
                  { icon: "chart", label: "Xem kết quả", onClick: () => navigate("/training/results") },
                  {
                    icon: practice.is_closed ? "unlock" : "lock",
                    label: practice.is_closed ? "Mở khóa kỳ" : "Khóa kỳ",
                    onClick: () => actions.toggleLock(practice),
                  },
                  { icon: "trash", label: "Xóa", danger: true, onClick: () => actions.remove(practice) },
                ]}
              />
            </div>
          ))}
      </div>

      {practice?.is_closed && !archived && (
        <SurveyClosedNotice survey={practice} onUnlock={() => actions.toggleLock(practice)} />
      )}
      {(archived || locked) && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0">
            {archived
              ? `Kỳ đang nằm trong Lưu trữ${practice?.archived_by_name ? `, ${practice.archived_by_name} xóa` : ""}. Không đánh giá được.`
              : "Đã có lượt đánh giá nên tiêu chí, điểm và % đạt được khóa để các kết quả so được với nhau. Vẫn đổi được tên, danh mục, trạng thái."}
          </p>
        </div>
      )}

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-semibold text-slate-900">Thông tin kỳ</h2>
          {practice && (
            <div role="radiogroup" aria-label="Trạng thái kỳ" className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:w-64">
              {EXAM_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={practice.status === s}
                  disabled={mutation.isPending || readOnly}
                  onClick={() => s !== practice.status && save(s)}
                  className={`min-h-[2.5rem] rounded-lg px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60 ${
                    practice.status === s
                      ? s === "published"
                        ? "bg-brand-700 text-white shadow-sm"
                        : "bg-white text-brand-700 shadow-sm"
                      : "text-slate-600 hover:text-brand-700"
                  }`}
                >
                  {EXAM_STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          )}
        </div>
        {practice && (
          <p className="mt-1 text-sm text-slate-500">
            {practice.is_closed && practice.status === "published"
              ? "Đang công khai nhưng đã khóa: mở khóa rồi mới đánh giá tiếp được."
              : practice.status === "published"
              ? "Đang công khai: bấm Đánh giá để chấm từng người."
              : "Bản nháp: công khai rồi mới đánh giá được. Ngày công khai đầu tiên là ngày thực hiện ở Kết quả đánh giá."}
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-4">
            <label htmlFor="practice-name" className="mb-1 block text-sm font-medium text-slate-700">
              Tên kỳ đánh giá <span className="text-red-500">*</span>
            </label>
            <input
              id="practice-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={EXAM_LIMITS.name}
              placeholder="Nhập tên kỳ đánh giá"
              autoFocus={creating}
              disabled={readOnly}
              aria-invalid={submitted && !!errors.name}
              className={fieldClass(submitted && !!errors.name)}
            />
            {submitted && errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>
          <div className="col-span-2 sm:col-span-3">
            <label htmlFor="practice-category" className="mb-1 block text-sm font-medium text-slate-700">
              Danh mục <span className="text-red-500">*</span>
            </label>
            {readOnly ? (
              <p className={`${fieldClass(false)} bg-slate-50 text-slate-600`}>{practice?.category?.name ?? "—"}</p>
            ) : (
              <ManagedCategorySelect
                id="practice-category"
                value={categoryId}
                onChange={setCategoryId}
                queryKey={PRACTICE_CATEGORIES_KEY}
                invalidateKeys={[SURVEYS_KEY, EXAM_RESULTS_KEY]}
                load={listPracticeCategories}
                getCount={(c) => c.survey_count}
                create={createPracticeCategory}
                rename={renamePracticeCategory}
                remove={deletePracticeCategory}
                itemLabel="kỳ thực hành"
                invalid={submitted && !!errors.category}
              />
            )}
            {submitted && errors.category && <p className="mt-1 text-xs text-red-600">{errors.category}</p>}
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor="practice-pass" className="mb-1 block text-sm font-medium text-slate-700">
              Đạt từ <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                id="practice-pass"
                inputMode="numeric"
                value={pass}
                onChange={(e) => setPass(digitsOnly(e.target.value))}
                disabled={criteriaLocked}
                aria-invalid={!!errors.pass}
                className={`${fieldClass(!!errors.pass)} pr-10`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
            </div>
            {errors.pass ? (
              <p className="mt-1 text-xs text-red-600">{errors.pass}</p>
            ) : (
              total > 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  {formatPoints(passPoints!)} / {formatPoints(total)} điểm
                </p>
              )
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Tiêu chí đánh giá ({filled.length})</h2>
            <p className="mt-0.5 text-sm text-slate-500" aria-live="polite">
              Tổng <strong className="text-brand-700">{formatPoints(total)} điểm</strong>. Người được đánh giá đạt tiêu chí
              nào thì được đủ điểm tiêu chí đó.
            </p>
          </div>
        </div>
        <ol className="divide-y divide-slate-100">
          {rows.map((row, index) => {
            const error = submitted ? rowError(row) : row.value === undefined ? rowError(row) : null;
            return (
              <li key={row.key} className="flex items-start gap-2 px-3 py-3 sm:gap-3 sm:px-4">
                <span className="w-6 shrink-0 pt-2 text-sm tabular-nums text-slate-400">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <textarea
                      data-criterion-content
                      value={row.content}
                      onChange={(e) => updateRow(row.key, { content: e.target.value })}
                      maxLength={PRACTICE_LIMITS.criterion}
                      rows={1}
                      placeholder="Nội dung tiêu chí"
                      aria-label={`Nội dung tiêu chí ${index + 1}`}
                      disabled={criteriaLocked}
                      className={`${fieldClass(!!error && !row.content.trim())} min-h-[2.5rem] resize-y sm:flex-1`}
                    />
                    <div className="relative sm:w-28">
                      <input
                        value={row.points}
                        onChange={(e) => updateRow(row.key, { points: e.target.value })}
                        inputMode="decimal"
                        maxLength={7}
                        placeholder="Điểm"
                        aria-label={`Điểm tiêu chí ${index + 1}`}
                        disabled={criteriaLocked}
                        className={`${fieldClass(!!error && !!row.content.trim())} pr-12 tabular-nums`}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                        điểm
                      </span>
                    </div>
                  </div>
                  {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
                </div>
                {!criteriaLocked && (
                  <ActionMenu
                    title={`Tiêu chí ${index + 1}`}
                    items={[
                      index > 0 && { icon: "chevron-left", label: "Chuyển lên trên", onClick: () => move(index, -1) },
                      index < rows.length - 1 && {
                        icon: "chevron-right",
                        label: "Chuyển xuống dưới",
                        onClick: () => move(index, 1),
                      },
                      {
                        icon: "trash",
                        label: "Xóa tiêu chí",
                        danger: true,
                        onClick: () => setCriteria((list) => list.filter((c) => c.key !== row.key)),
                      },
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ol>
        <div ref={listEnd} />
        {!criteriaLocked && (
          <div className="border-t border-slate-200 p-3 sm:p-4">
            <Button
              variant="secondary"
              onClick={addRow}
              disabled={criteria.length >= PRACTICE_LIMITS.criteria}
              className="w-full sm:w-auto"
            >
              <Icon name="plus" className="h-4 w-4" />
              Thêm tiêu chí
            </Button>
          </div>
        )}
        {submitted && errors.criteria && <p className="px-4 pb-4 text-sm text-red-600">{errors.criteria}</p>}
      </section>

      {creating ? (
        <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] sm:mx-0 sm:rounded-2xl sm:border">
          <Button variant="secondary" onClick={() => save("draft")} disabled={mutation.isPending} className="max-sm:flex-1">
            Lưu nháp
          </Button>
          <Button onClick={() => save("published")} disabled={mutation.isPending} className="max-sm:flex-1">
            {mutation.isPending ? "Đang lưu..." : "Lưu và công khai"}
          </Button>
        </div>
      ) : (
        dirty && (
          <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] sm:mx-0 sm:rounded-2xl sm:border">
            <p className={`min-w-0 text-sm ${allErrors.length ? "text-red-600" : "text-slate-600"}`} aria-live="polite">
              {allErrors[0] ?? "Có thay đổi chưa lưu"}
            </p>
            <div className="flex shrink-0 gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setName(initial.name);
                  setCategoryId(initial.categoryId);
                  setPass(initial.pass);
                  setCriteria(initial.criteria);
                  setSubmitted(false);
                }}
                disabled={mutation.isPending}
              >
                Hủy
              </Button>
              <Button onClick={() => save(practice!.status)} disabled={allErrors.length > 0 || mutation.isPending}>
                {mutation.isPending ? "Đang lưu..." : "Lưu"}
              </Button>
            </div>
          </div>
        )
      )}
      {actions.dialogs}
    </>
  );
}
