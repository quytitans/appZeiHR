import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { examKey, EXAMS_KEY, fillExam, getExam, MY_EXAMS_KEY, saveExamPoints, updateExam } from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { DateInput, toIsoDate } from "@/components/ui/DateInput";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime } from "@/features/documents/format";
import { DifficultyBadge } from "@/features/training/components/DifficultyBadge";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { ExamRetakeField } from "@/features/training/components/ExamRetakeField";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { QuestionOptionList } from "@/features/training/components/QuestionOptionList";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useExamActions } from "@/features/training/useExamActions";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import {
  candidateName,
  digitsOnly,
  EXAM_LIMITS,
  EXAM_STATUS_HINTS,
  EXAM_STATUS_LABELS,
  EXAM_STATUSES,
  formatPoints,
  minutesError,
  passPercentError,
  type ExamDetail,
  type ExamStatus,
} from "@/types/exam";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_TYPE_LABELS,
  type QuestionDifficulty,
} from "@/types/training";

const CANDIDATES_SHOWN = 12;

/** Ô điểm: nhận cả "0,5" và "0.5". null = để trống, undefined = sai */
function parsePoints(text: string): number | null | undefined {
  const value = text.trim().replace(",", ".");
  if (!value) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const points = Number(value);
  return points > 0 && points <= EXAM_LIMITS.points ? points : undefined;
}
const pointsText = (points: number | null) => (points === null ? "" : String(points).replace(".", ","));

const inputClass = (invalid: boolean) =>
  `rounded-lg border px-2 py-2 text-center text-sm tabular-nums focus:outline-none focus:ring-2 ${
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;

const settingClass = (invalid: boolean) =>
  `w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;

/** Chi tiết 1 đề: cấu hình, người thi, điểm từng câu. Sửa ngay trên trang, lưu chung 1 nút. */
export function ExamDetailPage() {
  const canManage = useCanManageTraining();
  const examId = Number(useParams().examId);

  const { data: exam, isLoading, error } = useQuery({
    queryKey: examKey(examId),
    queryFn: () => getExam(examId),
    enabled: canManage && Number.isInteger(examId),
  });

  if (!canManage) return <Navigate to="/training" replace />;

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to={exam?.archived_at ? "/training/exams/archive" : "/training/exams"}
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          {exam?.archived_at ? "Lưu trữ đề thi" : "Ngân hàng đề thi"}
        </Link>
        {isLoading && <p className="py-16 text-center text-sm text-slate-400">Đang tải...</p>}
        {!isLoading && !exam && (
          <p className="py-16 text-center text-sm text-red-600">
            {getErrorDetail(error) ?? "Không tải được đề thi. Vui lòng tải lại trang."}
          </p>
        )}
        {/* key: chuyển sang đề khác (vd sau khi nhân bản) thì bỏ điểm đang gõ dở của đề cũ */}
        {exam && <ExamContent key={exam.id} exam={exam} />}
      </div>
    </PageShell>
  );
}

function ExamContent({ exam }: { exam: ExamDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((state) => !!state.user && ACCESS_ADMIN_ROLES.includes(state.user.role));
  const archived = !!exam.archived_at;
  /** Đã có người làm bài (hoặc đang ở Lưu trữ): chỉ xem cấu hình, câu hỏi, điểm */
  const readOnly = exam.is_locked || archived;
  const actions = useExamActions({
    onCloned: (copy) => navigate(`/training/exams/${copy.id}`),
    onDeleted: () => navigate("/training/exams", { replace: true }),
  });
  /** Điểm đang sửa, chưa lưu (id câu -> chữ trong ô) */
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  /** Cấu hình đang sửa, chưa lưu */
  const [edits, setEdits] = useState<Partial<Record<"name" | "target" | "minutes" | "pass" | "due", string>>>({});
  const [retakeEdit, setRetakeEdit] = useState<boolean | null>(null);
  /** Vừa bấm Công khai nhưng đề còn thiếu -> hiện danh sách việc phải làm */
  const [publishTried, setPublishTried] = useState(false);
  const [bulkScope, setBulkScope] = useState<QuestionDifficulty | "">("");
  const [bulkPoints, setBulkPoints] = useState("");
  const [showAnswers, setShowAnswers] = useState(false);
  const [showAllPeople, setShowAllPeople] = useState(false);

  const rows = exam.questions.map((question) => {
    const text = drafts[question.id] ?? pointsText(question.points);
    return { question, text, points: parsePoints(text) };
  });
  const changed = rows.filter((r) => r.points !== r.question.points);
  const hasInvalid = rows.some((r) => r.points === undefined);
  // Cộng theo phần trăm điểm để không lệch số lẻ (0,1 + 0,2)
  const total = rows.reduce((sum, r) => sum + Math.round((r.points ?? 0) * 100), 0) / 100;
  const unscored = rows.filter((r) => r.points === null).length;

  const settings = {
    name: edits.name ?? exam.name,
    target: edits.target ?? String(exam.target_question_count),
    minutes: edits.minutes ?? String(exam.duration_minutes),
    pass: edits.pass ?? String(exam.pass_percent),
  };
  const allowRetake = retakeEdit ?? exam.allow_retake;
  const dueDate = edits.due ?? exam.due_date ?? "";
  const settingsChanged =
    settings.name.trim() !== exam.name ||
    Number(settings.target) !== exam.target_question_count ||
    Number(settings.minutes) !== exam.duration_minutes ||
    Number(settings.pass) !== exam.pass_percent ||
    dueDate !== (exam.due_date ?? "") ||
    allowRetake !== exam.allow_retake;
  const dirty = !readOnly && (changed.length > 0 || settingsChanged);

  const settingErrors = {
    name: !settings.name.trim()
      ? "Vui lòng nhập tên đề thi"
      : settings.name.trim().length > EXAM_LIMITS.name // tên hệ thống ghép thêm hậu tố có thể dài hơn giới hạn
        ? `Tên tối đa ${EXAM_LIMITS.name} ký tự`
        : null,
    target:
      Number(settings.target) < rows.length
        ? `Đề đang có ${rows.length} câu`
        : Number(settings.target) > EXAM_LIMITS.questions
          ? `Tối đa ${EXAM_LIMITS.questions} câu`
          : null,
    minutes: minutesError(settings.minutes),
    pass: passPercentError(settings.pass),
  };
  const formErrors = [
    settingErrors.name,
    settingErrors.target && `Số câu hỏi: ${settingErrors.target}`,
    settingErrors.minutes && `Thời gian làm bài: ${settingErrors.minutes}`,
    settingErrors.pass && `Tỉ lệ đạt: ${settingErrors.pass}`,
    hasInvalid && `Điểm phải lớn hơn 0, tối đa ${EXAM_LIMITS.points} và 2 số lẻ`,
  ].filter((e): e is string => !!e);
  const missingQuestions = Math.max(0, Number(settings.target) - rows.length);
  // Khớp publish_errors ở backend (exam_service.py) - sửa thì sửa cả 2
  const publishErrors = [
    ...formErrors,
    missingQuestions > 0 && `Mới có ${rows.length}/${settings.target} câu hỏi`,
    unscored > 0 && `Còn ${unscored} câu chưa đặt điểm`,
    exam.candidates.length === 0 && "Chưa chọn người thi",
    !dueDate && "Chưa đặt hạn làm bài",
    // Đề đang công khai đã quá hạn vẫn sửa được phần khác, chỉ không đặt hạn mới về quá khứ
    !!dueDate &&
      dueDate < toIsoDate(new Date()) &&
      (exam.status === "draft" || dueDate !== exam.due_date) &&
      "Hạn làm bài đã qua",
  ].filter((e): e is string => !!e);
  const saveErrors = exam.status === "published" ? publishErrors : formErrors;

  useEffect(() => {
    if (!dirty) return;
    const confirmLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [dirty]);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
    return queryClient.invalidateQueries({ queryKey: examKey(exam.id) });
  }

  const mutation = useMutation({
    mutationFn: async (status: ExamStatus) => {
      const savePoints = () =>
        changed.length
          ? saveExamPoints(exam.id, changed.map((r) => ({ id: r.question.id, points: r.points ?? null })))
          : null;
      const saveSettings = () =>
        updateExam(exam.id, {
          name: settings.name.trim(),
          status,
          target_question_count: Number(settings.target),
          pass_percent: Number(settings.pass),
          duration_minutes: Number(settings.minutes),
          due_date: dueDate || null,
          allow_retake: allowRetake,
        });
      // Về Bản nháp trước rồi mới được bỏ trống điểm; ngược lại phải đủ điểm rồi mới công khai được
      if (status === "draft") {
        await saveSettings();
        await savePoints();
      } else {
        await savePoints();
        await saveSettings();
      }
    },
    onSuccess: async (_, status) => {
      await refresh();
      setDrafts({});
      setEdits({});
      setRetakeEdit(null);
      setPublishTried(false);
      toast.success(
        status === exam.status ? "Đã lưu đề thi" : status === "published" ? "Đã công khai đề thi" : "Đã chuyển về Bản nháp",
      );
    },
    onError: (err) => {
      refresh(); // có thể đã lưu được 1 phần
      toast.error(getErrorDetail(err) ?? "Không lưu được đề thi. Vui lòng thử lại.");
    },
  });

  const fillMutation = useMutation({
    mutationFn: async () => {
      // Số câu vừa sửa trên màn hình phải được lưu thì mới biết cần bổ sung bao nhiêu
      if (Number(settings.target) !== exam.target_question_count) {
        await updateExam(exam.id, {
          name: exam.name,
          status: exam.status,
          target_question_count: Number(settings.target),
          pass_percent: exam.pass_percent,
          duration_minutes: exam.duration_minutes,
          due_date: exam.due_date,
          allow_retake: exam.allow_retake,
        });
      }
      return fillExam(exam.id);
    },
    onSuccess: async (saved) => {
      await refresh();
      const added = saved.question_count - rows.length;
      const still = saved.target_question_count - saved.question_count;
      if (still > 0) toast.warning(`Đã thêm ${added} câu, vẫn thiếu ${still} câu vì danh mục đã hết câu hỏi`);
      else toast.success(`Đã thêm ${added} câu hỏi`);
    },
    onError: (err) => {
      refresh();
      toast.error(getErrorDetail(err) ?? "Không bổ sung được câu hỏi. Vui lòng thử lại.");
    },
  });
  const busy = mutation.isPending || fillMutation.isPending;

  function changeStatus(status: ExamStatus) {
    if (status === exam.status || busy || readOnly) return;
    if (status === "published" && publishErrors.length) {
      setPublishTried(true);
      return;
    }
    if (status === "draft" && formErrors.length) {
      toast.error(formErrors[0]);
      return;
    }
    mutation.mutate(status);
  }

  const settingField = (key: keyof typeof settings, label: string, unit?: string) => (
    <div>
      <label htmlFor={`exam-${key}`} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={`exam-${key}`}
          value={settings[key]}
          onChange={(e) => setEdits({ ...edits, [key]: unit ? digitsOnly(e.target.value) : e.target.value })}
          inputMode={unit ? "numeric" : undefined}
          disabled={busy || readOnly}
          aria-invalid={!!settingErrors[key]}
          aria-describedby={settingErrors[key] ? `exam-${key}-error` : undefined}
          className={`${settingClass(!!settingErrors[key])} ${unit ? "pr-12" : ""}`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{unit}</span>
        )}
      </div>
      {settingErrors[key] && (
        <p id={`exam-${key}-error`} className="mt-1 text-xs text-red-600">
          {settingErrors[key]}
        </p>
      )}
    </div>
  );

  const bulkValue = parsePoints(bulkPoints);
  function applyBulk() {
    if (!bulkValue) return;
    const next = { ...drafts };
    for (const { question } of rows) {
      if (!bulkScope || question.difficulty === bulkScope) next[question.id] = pointsText(bulkValue);
    }
    setDrafts(next);
  }

  function clone() {
    if (dirty) toast.warning("Vui lòng lưu thay đổi trước khi nhân bản");
    else actions.clone(exam);
  }

  const people = showAllPeople ? exam.candidates : exam.candidates.slice(0, CANDIDATES_SHOWN);

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3 sm:mb-6 sm:mt-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 [overflow-wrap:anywhere]">{exam.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
            <span className="tabular-nums">{exam.code}</span>
            <ExamKindBadge kind={exam.kind} />
            <ExamStatusBadge status={exam.status} />
            <span className="[overflow-wrap:anywhere]">{exam.category.name}</span>
          </div>
        </div>
        {archived ? (
          isAdmin && (
            <Button onClick={() => actions.restore(exam)} className="shrink-0">
              <Icon name="refresh" className="h-4 w-4" />
              Khôi phục
            </Button>
          )
        ) : (
        <div className="flex shrink-0 gap-2">
          <Button variant="secondary" onClick={clone} disabled={actions.cloning} className="max-sm:hidden">
            <Icon name="copy" className="h-4 w-4" />
            {actions.cloning ? "Đang nhân bản..." : "Nhân bản"}
          </Button>
          <ActionMenu
            variant="outline"
            title={exam.name}
            items={[
              { icon: "personnel", label: "Chọn người thi", onClick: () => actions.editCandidates(exam) },
              { icon: "copy", label: "Nhân bản", onClick: clone, disabled: actions.cloning },
              { icon: "trash", label: "Xóa", danger: true, onClick: () => actions.remove(exam) },
            ]}
          />
        </div>
        )}
      </div>

      {readOnly && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
          {archived ? (
            <p className="min-w-0">
              Đề đang nằm trong Lưu trữ
              {exam.archived_by_name && `, ${exam.archived_by_name} xóa`} lúc {formatDateTime(exam.archived_at!)}. Người thi
              không thấy đề này.
            </p>
          ) : (
            <p className="min-w-0">
              Đã có {exam.attempted_user_ids.length} người làm bài nên cấu hình, câu hỏi và điểm được khóa. Cần thay đổi thì{" "}
              <button
                type="button"
                onClick={clone}
                disabled={actions.cloning}
                className="rounded font-semibold underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                nhân bản thành đề mới
              </button>
              . Vẫn thêm được người thi.
            </p>
          )}
        </div>
      )}

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Cấu hình</h2>
            <p className="mt-0.5 text-sm text-slate-500">{archived ? "Trạng thái lúc xóa." : EXAM_STATUS_HINTS[exam.status]}</p>
          </div>
          <div
            role="radiogroup"
            aria-label="Trạng thái đề thi"
            className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:w-64"
          >
            {EXAM_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={exam.status === s}
                disabled={busy || (readOnly && exam.status !== s)}
                onClick={() => changeStatus(s)}
                className={`min-h-[2.5rem] rounded-lg px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${readOnly ? "disabled:cursor-not-allowed disabled:opacity-50" : "disabled:cursor-wait"} ${
                  exam.status === s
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
        </div>

        {publishTried && exam.status === "draft" && (
          <div
            role="alert"
            className={`mt-3 rounded-xl px-4 py-3 text-sm ${publishErrors.length ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}
          >
            {publishErrors.length ? (
              <>
                <p className="font-medium">Chưa công khai được, đề còn thiếu:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {publishErrors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="font-medium">Đề đã đủ thông tin. Bấm Công khai để người thi thấy đề.</p>
            )}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 items-start gap-3 lg:grid-cols-4">
          <div className="col-span-2 lg:col-span-4">{settingField("name", "Tên đề thi")}</div>
          {settingField("target", "Số câu hỏi", "câu")}
          {settingField("minutes", "Thời gian làm bài", "phút")}
          <div>
            {settingField("pass", "Đạt từ", "%")}
            {!settingErrors.pass && !hasInvalid && unscored === 0 && (
              <p className="mt-1 text-xs text-slate-500">
                {formatPoints((total * Number(settings.pass)) / 100)} / {formatPoints(total)} điểm
              </p>
            )}
          </div>
          <div>
            <label htmlFor="exam-due" className="mb-1 block text-sm font-medium text-slate-700">
              Hạn làm bài
            </label>
            <DateInput
              id="exam-due"
              label="Hạn làm bài"
              value={dueDate}
              onChange={(due) => setEdits({ ...edits, due })}
              min={toIsoDate(new Date())}
              disabled={busy || readOnly}
              inputClassName="py-2"
            />
            <p className={`mt-1 text-xs ${exam.is_overdue && dueDate === exam.due_date ? "text-red-600" : "text-slate-500"}`}>
              {exam.is_overdue && dueDate === exam.due_date ? "Đã quá hạn" : "Đến hết ngày này"}
            </p>
          </div>
          <div className="col-span-2 lg:col-span-4">
            <ExamRetakeField value={allowRetake} onChange={setRetakeEdit} disabled={busy || readOnly} />
          </div>
        </div>

        {!readOnly && missingQuestions > 0 && !settingErrors.target && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
            <span>
              Đề mới có {rows.length}/{settings.target} câu, thiếu {missingQuestions} câu.
            </span>
            {exam.status === "draft" && (
              <Button variant="secondary" onClick={() => fillMutation.mutate()} disabled={busy} className="!px-3 !py-2">
                <Icon name="plus" className="h-4 w-4" />
                {fillMutation.isPending ? "Đang thêm..." : "Bổ sung câu hỏi"}
              </Button>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Người thi ({exam.candidates.length})</h2>
          {!archived && (
            <Button variant="secondary" onClick={() => actions.editCandidates(exam)} className="!px-3 !py-2">
              <Icon name="personnel" className="h-4 w-4" />
              Chọn người thi
            </Button>
          )}
        </div>
        {exam.candidates.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Chưa chọn ai được thi đề này.</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {people.map((c) => {
              const inactive = !c.is_active || c.work_status === "terminated";
              return (
                <li
                  key={c.id}
                  title={[c.position_title, c.department_name].filter(Boolean).join(" · ")}
                  className={`max-w-full truncate rounded-full px-3 py-1 text-sm ${
                    inactive ? "bg-amber-50 text-amber-700" : "bg-brand-50 text-brand-700"
                  }`}
                >
                  {candidateName(c)}
                  {inactive && ` (${c.work_status === "terminated" ? "đã nghỉ việc" : "tài khoản bị khóa"})`}
                </li>
              );
            })}
            {exam.candidates.length > CANDIDATES_SHOWN && (
              <li>
                <button
                  type="button"
                  onClick={() => setShowAllPeople((v) => !v)}
                  className="rounded-full px-3 py-1 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  {showAllPeople ? "Thu gọn" : `Xem thêm ${exam.candidates.length - CANDIDATES_SHOWN} người`}
                </button>
              </li>
            )}
          </ul>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-semibold text-slate-900">Câu hỏi và điểm ({rows.length})</h2>
              <p className="mt-0.5 text-sm text-slate-500" aria-live="polite">
                Tổng <strong className="text-brand-700">{formatPoints(total)} điểm</strong>
                {unscored > 0 && <span className="text-amber-700"> · {unscored} câu chưa đặt điểm</span>}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAnswers((v) => !v)}
              aria-pressed={showAnswers}
              className="inline-flex min-h-[2.5rem] shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Icon name="eye" className="h-4 w-4" />
              {showAnswers ? "Ẩn đáp án" : "Hiện đáp án"}
            </button>
          </div>
          {!readOnly && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyBulk();
            }}
            className="mt-3 flex items-center gap-2 sm:max-w-md"
          >
            <select
              value={bulkScope}
              onChange={(e) => setBulkScope(e.target.value as QuestionDifficulty | "")}
              aria-label="Đặt điểm nhanh cho nhóm câu"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            >
              <option value="">Tất cả câu</option>
              {QUESTION_DIFFICULTIES.filter((d) => exam.difficulty_counts[d]).map((d) => (
                <option key={d} value={d}>
                  Câu {QUESTION_DIFFICULTY_LABELS[d]} ({exam.difficulty_counts[d]})
                </option>
              ))}
            </select>
            <input
              value={bulkPoints}
              onChange={(e) => setBulkPoints(e.target.value)}
              inputMode="decimal"
              maxLength={7}
              placeholder="Điểm"
              aria-label="Điểm mỗi câu"
              aria-invalid={bulkValue === undefined}
              className={`w-20 shrink-0 ${inputClass(bulkValue === undefined)}`}
            />
            <Button type="submit" variant="secondary" disabled={!bulkValue} className="shrink-0 !px-3 !py-2">
              Áp dụng
            </Button>
          </form>
          )}
        </div>

        <ol className="divide-y divide-slate-100">
          {rows.map(({ question, text, points }, index) => (
            <li key={question.id} className="flex items-start gap-3 px-4 py-3">
              <span className="w-6 shrink-0 pt-0.5 text-sm tabular-nums text-slate-400">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-line text-sm text-slate-900 [overflow-wrap:anywhere]">{question.content}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <DifficultyBadge difficulty={question.difficulty} />
                  <span>{QUESTION_TYPE_LABELS[question.type]}</span>
                  <span className="tabular-nums">{question.question_code ?? "Câu gốc đã xóa"}</span>
                </div>
                {showAnswers && <QuestionOptionList options={question.options} />}
              </div>
              <div className="w-20 shrink-0 text-right">
                {readOnly ? (
                  <span className="text-sm font-medium tabular-nums text-slate-700">
                    {question.points === null ? "—" : `${formatPoints(question.points)} điểm`}
                  </span>
                ) : (
                <input
                  value={text}
                  onChange={(e) => setDrafts({ ...drafts, [question.id]: e.target.value })}
                  inputMode="decimal"
                  maxLength={7}
                  placeholder="Điểm"
                  aria-label={`Điểm câu ${index + 1}`}
                  aria-invalid={points === undefined}
                  disabled={busy}
                  className={`w-full ${inputClass(points === undefined)}`}
                />
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {dirty && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] sm:mx-0 sm:rounded-2xl sm:border">
          <p className={`min-w-0 text-sm ${saveErrors.length ? "text-red-600" : "text-slate-600"}`} aria-live="polite">
            {saveErrors[0] ?? "Có thay đổi chưa lưu"}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setDrafts({});
                setEdits({});
                setRetakeEdit(null);
              }}
              disabled={busy}
            >
              Hủy
            </Button>
            <Button onClick={() => mutation.mutate(exam.status)} disabled={saveErrors.length > 0 || busy}>
              {mutation.isPending ? "Đang lưu..." : "Lưu"}
            </Button>
          </div>
        </div>
      )}
      {actions.dialogs}
    </>
  );
}
