import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { EXAM_RESULTS_KEY, EXAMS_KEY, getSurvey, MY_EXAMS_KEY, surveyKey, SURVEYS_KEY, updateSurvey } from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { DateInput, toIsoDate } from "@/components/ui/DateInput";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime } from "@/features/documents/format";
import { ExamDueText } from "@/features/training/components/ExamDueText";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { ExamRetakeField } from "@/features/training/components/ExamRetakeField";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { SurveyClosedBadge, SurveyClosedNotice } from "@/features/training/components/SurveyLock";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useSurveyActions } from "@/features/training/useSurveyActions";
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
  surveyPublishErrors,
  type ExamStatus,
  type ExamSummary,
  type SurveyDetail,
} from "@/types/exam";

const CANDIDATES_SHOWN = 12;

const settingClass = (invalid: boolean) =>
  `w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;

/** Chi tiết 1 kỳ khảo sát: cấu hình thi, trạng thái, người thi, các đề. Sửa ngay trên trang, lưu chung 1 nút. */
export function SurveyDetailPage() {
  const canManage = useCanManageTraining();
  const surveyId = Number(useParams().surveyId);

  const { data: survey, isLoading, error } = useQuery({
    queryKey: surveyKey(surveyId),
    queryFn: () => getSurvey(surveyId),
    enabled: canManage && Number.isInteger(surveyId),
  });

  if (!canManage) return <Navigate to="/training" replace />;

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to={survey?.archived_at ? "/training/exams/archive" : "/training/exams"}
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          {survey?.archived_at ? "Lưu trữ" : "Khảo sát đánh giá nội bộ"}
        </Link>
        {isLoading && <p className="py-16 text-center text-sm text-slate-400">Đang tải...</p>}
        {!isLoading && !survey && (
          <p className="py-16 text-center text-sm text-red-600">
            {getErrorDetail(error) ?? "Không tải được kỳ khảo sát. Vui lòng tải lại trang."}
          </p>
        )}
        {survey?.kind === "practice" && <Navigate to={`/training/practice/${survey.id}`} replace />}
        {survey && survey.kind === "theory" && <SurveyContent key={survey.id} survey={survey} />}
      </div>
    </PageShell>
  );
}

function SurveyContent({ survey }: { survey: SurveyDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((state) => !!state.user && ACCESS_ADMIN_ROLES.includes(state.user.role));
  const archived = !!survey.archived_at;
  const actions = useSurveyActions({ onDeleted: () => navigate("/training/exams", { replace: true }) });
  /** Cấu hình đang sửa, chưa lưu */
  const [edits, setEdits] = useState<Partial<Record<"name" | "minutes" | "pass" | "due", string>>>({});
  const [retakeEdit, setRetakeEdit] = useState<boolean | null>(null);
  /** Vừa bấm Công khai nhưng kỳ còn thiếu -> hiện danh sách việc phải làm */
  const [publishTried, setPublishTried] = useState(false);
  const [showAllPeople, setShowAllPeople] = useState(false);

  const settings = {
    name: edits.name ?? survey.name,
    minutes: edits.minutes ?? String(survey.duration_minutes),
    pass: edits.pass ?? String(survey.pass_percent),
  };
  const allowRetake = retakeEdit ?? survey.allow_retake;
  const dueDate = edits.due ?? survey.due_date ?? "";
  const dirty =
    !archived &&
    (settings.name.trim() !== survey.name ||
      Number(settings.minutes) !== survey.duration_minutes ||
      Number(settings.pass) !== survey.pass_percent ||
      dueDate !== (survey.due_date ?? "") ||
      allowRetake !== survey.allow_retake);

  const settingErrors = {
    name: !settings.name.trim()
      ? "Vui lòng nhập tên kỳ khảo sát"
      : settings.name.trim().length > EXAM_LIMITS.name
        ? `Tên tối đa ${EXAM_LIMITS.name} ký tự`
        : null,
    minutes: minutesError(settings.minutes),
    pass: passPercentError(settings.pass),
  };
  const formErrors = [
    settingErrors.name,
    settingErrors.minutes && `Thời gian làm bài: ${settingErrors.minutes}`,
    settingErrors.pass && `Tỉ lệ đạt: ${settingErrors.pass}`,
  ].filter((e): e is string => !!e);
  const publishErrors = [
    ...formErrors,
    ...surveyPublishErrors({ ...survey, due_date: dueDate || null }),
    // Kỳ đang công khai đã quá hạn vẫn sửa được phần khác, chỉ không đặt hạn mới về quá khứ (khớp update_survey)
    !!dueDate &&
      dueDate < toIsoDate(new Date()) &&
      (survey.status === "draft" || dueDate !== survey.due_date) &&
      "Hạn làm bài đã qua",
  ].filter((e): e is string => !!e);
  const saveErrors = survey.status === "published" ? publishErrors : formErrors;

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
    queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
    queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: EXAM_RESULTS_KEY });
    return queryClient.invalidateQueries({ queryKey: surveyKey(survey.id) });
  }

  const mutation = useMutation({
    mutationFn: (status: ExamStatus) =>
      updateSurvey(survey.id, {
        name: settings.name.trim(),
        status,
        pass_percent: Number(settings.pass),
        duration_minutes: Number(settings.minutes),
        due_date: dueDate || null,
        allow_retake: allowRetake,
      }),
    onSuccess: async (_, status) => {
      await refresh();
      setEdits({});
      setRetakeEdit(null);
      setPublishTried(false);
      toast.success(
        status === survey.status
          ? "Đã lưu kỳ khảo sát"
          : status === "published"
            ? "Đã công khai kỳ khảo sát"
            : "Đã chuyển về Bản nháp",
      );
    },
    onError: (err) => {
      refresh();
      toast.error(getErrorDetail(err) ?? "Không lưu được kỳ khảo sát. Vui lòng thử lại.");
    },
  });
  const busy = mutation.isPending;

  function changeStatus(status: ExamStatus) {
    if (status === survey.status || busy || archived) return;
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

  const settingField = (key: keyof typeof settings, label: string, unit?: string, locked?: boolean) => (
    <div>
      <label htmlFor={`survey-${key}`} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={`survey-${key}`}
          value={settings[key]}
          onChange={(e) => setEdits({ ...edits, [key]: unit ? digitsOnly(e.target.value) : e.target.value })}
          inputMode={unit ? "numeric" : undefined}
          maxLength={unit ? undefined : EXAM_LIMITS.name}
          disabled={busy || archived || locked}
          aria-invalid={!!settingErrors[key]}
          aria-describedby={settingErrors[key] ? `survey-${key}-error` : undefined}
          className={`${settingClass(!!settingErrors[key])} ${unit ? "pr-12" : ""}`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{unit}</span>
        )}
      </div>
      {settingErrors[key] && (
        <p id={`survey-${key}-error`} className="mt-1 text-xs text-red-600">
          {settingErrors[key]}
        </p>
      )}
    </div>
  );

  const activeExams = survey.exams.filter((e) => !e.archived_at);
  const archivedExams = survey.exams.filter((e) => e.archived_at);
  const people = showAllPeople ? survey.candidates : survey.candidates.slice(0, CANDIDATES_SHOWN);
  const overdueShown = survey.is_overdue && dueDate === survey.due_date;

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3 sm:mb-6 sm:mt-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 [overflow-wrap:anywhere]">{survey.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-slate-500">
            <span className="font-medium tabular-nums text-slate-600">{survey.code}</span>
            <ExamStatusBadge status={survey.status} />
            {survey.is_closed && <SurveyClosedBadge />}
            {/* Dấu chấm ngăn các mục chữ để không dính vào nhau khi nằm cùng hàng */}
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="flex items-center gap-1.5">
                <Icon name="calendar" className="h-4 w-4 shrink-0 text-slate-400" />
                <ExamDueText exam={survey} />
              </span>
              <span aria-hidden className="text-slate-300">
                •
              </span>
              <span>Tạo lúc {formatDateTime(survey.created_at)}</span>
            </span>
          </div>
        </div>
        {archived ? (
          isAdmin && (
            <Button onClick={() => actions.restore(survey)} className="shrink-0">
              <Icon name="refresh" className="h-4 w-4" />
              Khôi phục
            </Button>
          )
        ) : (
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" onClick={() => actions.addExams(survey)} className="max-sm:hidden">
              <Icon name="plus" className="h-4 w-4" />
              Thêm đề
            </Button>
            <ActionMenu
              variant="outline"
              title={survey.name}
              items={[
                { icon: "personnel", label: "Chọn người thi", onClick: () => actions.editCandidates(survey) },
                { icon: "plus", label: "Thêm đề", onClick: () => actions.addExams(survey) },
                {
                  icon: survey.is_closed ? "unlock" : "lock",
                  label: survey.is_closed ? "Mở khóa kỳ" : "Khóa kỳ",
                  onClick: () => actions.toggleLock(survey),
                },
                { icon: "trash", label: "Xóa", danger: true, onClick: () => actions.remove(survey) },
              ]}
            />
          </div>
        )}
      </div>

      {survey.is_closed && !archived && (
        <SurveyClosedNotice survey={survey} onUnlock={() => actions.toggleLock(survey)} />
      )}
      {(archived || survey.is_locked) && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0">
            {archived ? (
              <>
                Kỳ đang nằm trong Lưu trữ
                {survey.archived_by_name && `, ${survey.archived_by_name} xóa`} lúc {formatDateTime(survey.archived_at!)}.
                Người thi không thấy kỳ này.
              </>
            ) : (
              <>
                Đã có {survey.attempted_user_ids.length} người làm bài nên số phút, % đạt và số lần thi được khóa để kết quả
                so được với nhau. Vẫn đổi được tên, hạn, trạng thái, thêm người thi và thêm đề.
              </>
            )}
          </p>
        </div>
      )}

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Cấu hình</h2>
            <p className="mt-0.5 text-sm text-slate-500">{archived ? "Trạng thái lúc xóa." : EXAM_STATUS_HINTS[survey.status]}</p>
          </div>
          <div role="radiogroup" aria-label="Trạng thái kỳ khảo sát" className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:w-64">
            {EXAM_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={survey.status === s}
                disabled={busy || (archived && survey.status !== s)}
                onClick={() => changeStatus(s)}
                className={`min-h-[2.5rem] rounded-lg px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${archived ? "disabled:cursor-not-allowed disabled:opacity-50" : "disabled:cursor-wait"} ${
                  survey.status === s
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

        {publishTried && survey.status === "draft" && (
          <div
            role="alert"
            className={`mt-3 rounded-xl px-4 py-3 text-sm ${publishErrors.length ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}
          >
            {publishErrors.length ? (
              <>
                <p className="font-medium">Chưa công khai được, kỳ còn thiếu:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {publishErrors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="font-medium">Kỳ đã đủ thông tin. Bấm Công khai để người thi thấy kỳ này.</p>
            )}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 items-start gap-3 lg:grid-cols-4">
          <div className="col-span-2 lg:col-span-4">{settingField("name", "Tên kỳ khảo sát")}</div>
          {settingField("minutes", "Thời gian làm bài", "phút", survey.is_locked)}
          {settingField("pass", "Đạt từ", "%", survey.is_locked)}
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor="survey-due" className="mb-1 block text-sm font-medium text-slate-700">
              Hạn làm bài
            </label>
            <DateInput
              id="survey-due"
              label="Hạn làm bài"
              value={dueDate}
              onChange={(due) => setEdits({ ...edits, due })}
              min={toIsoDate(new Date())}
              disabled={busy || archived}
              inputClassName="py-2"
            />
            <p className={`mt-1 text-xs ${overdueShown ? "text-red-600" : "text-slate-500"}`}>
              {overdueShown ? "Đã quá hạn" : "Đến hết ngày này"}
            </p>
          </div>
          <div className="col-span-2 lg:col-span-4">
            <ExamRetakeField value={allowRetake} onChange={setRetakeEdit} disabled={busy || archived || survey.is_locked} />
          </div>
        </div>
      </section>

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Người thi ({survey.candidates.length})</h2>
          {!archived && (
            <Button variant="secondary" onClick={() => actions.editCandidates(survey)} className="!px-3 !py-2">
              <Icon name="personnel" className="h-4 w-4" />
              Chọn người thi
            </Button>
          )}
        </div>
        {survey.candidates.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Chưa chọn ai được thi kỳ này.</p>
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
            {survey.candidates.length > CANDIDATES_SHOWN && (
              <li>
                <button
                  type="button"
                  onClick={() => setShowAllPeople((v) => !v)}
                  className="rounded-full px-3 py-1 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  {showAllPeople ? "Thu gọn" : `Xem thêm ${survey.candidates.length - CANDIDATES_SHOWN} người`}
                </button>
              </li>
            )}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Đề thi ({activeExams.length})</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {survey.ready_exam_count}/{activeExams.length} đề sẵn sàng. Mỗi lượt thi nhận ngẫu nhiên 1 đề sẵn sàng
              {survey.allow_retake ? ", thi lại ưu tiên đề chưa làm." : "."}
            </p>
          </div>
          {!archived && (
            <Button variant="secondary" onClick={() => actions.addExams(survey)} className="shrink-0 !px-3 !py-2">
              <Icon name="plus" className="h-4 w-4" />
              Thêm đề
            </Button>
          )}
        </div>
        {activeExams.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">Kỳ chưa có đề nào. Bấm Thêm đề để tạo.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {activeExams.map((exam) => (
              <ExamRow key={exam.id} exam={exam} />
            ))}
          </ul>
        )}
        {archivedExams.length > 0 && (
          <details className="border-t border-slate-200">
            <summary className="flex min-h-[2.75rem] cursor-pointer items-center px-4 text-sm font-medium text-slate-600 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500">
              {archivedExams.length} đề đã xóa
            </summary>
            <ul className="divide-y divide-slate-100 bg-slate-50/60">
              {archivedExams.map((exam) => (
                <ExamRow key={exam.id} exam={exam} />
              ))}
            </ul>
          </details>
        )}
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
                setEdits({});
                setRetakeEdit(null);
              }}
              disabled={busy}
            >
              Hủy
            </Button>
            <Button onClick={() => mutation.mutate(survey.status)} disabled={saveErrors.length > 0 || busy}>
              {mutation.isPending ? "Đang lưu..." : "Lưu"}
            </Button>
          </div>
        </div>
      )}
      {actions.dialogs}
    </>
  );
}

/** 1 đề trong kỳ: chạm để mở trang đề (đặt điểm, bổ sung câu, nhân bản, xóa) */
function ExamRow({ exam }: { exam: ExamSummary }) {
  const missing = exam.target_question_count - exam.question_count;
  const problems = [
    missing > 0 && `thiếu ${missing} câu`,
    exam.unscored_count > 0 && `${exam.unscored_count} câu chưa đặt điểm`,
  ].filter(Boolean);
  return (
    <li>
      <Link
        to={`/training/exams/${exam.id}`}
        className="flex items-center gap-3 px-4 py-3 hover:bg-brand-50/40 active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{exam.name}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="tabular-nums">{exam.code}</span>
            <ExamKindBadge kind={exam.kind} />
            <span className="min-w-0 max-w-full truncate">{exam.category.name}</span>
            <span>
              {exam.question_count} câu · {formatPoints(exam.total_points)} điểm
            </span>
            {exam.is_locked && <span>Đã có người làm</span>}
          </span>
        </span>
        <span className="shrink-0 text-right text-xs font-medium">
          {exam.archived_at ? (
            <span className="text-slate-500">Đã xóa</span>
          ) : exam.is_ready ? (
            <span className="text-slate-600">Sẵn sàng</span>
          ) : (
            <span className="text-amber-700">
              Chưa sẵn sàng
              <span className="block font-normal">{problems.join(", ")}</span>
            </span>
          )}
        </span>
        <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-slate-400" />
      </Link>
    </li>
  );
}
