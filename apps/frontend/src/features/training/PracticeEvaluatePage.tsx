import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";

import { EXAM_RESULTS_KEY, listCandidateOptions, SURVEYS_KEY } from "@/api/exams";
import { listDepartments } from "@/api/personnel";
import { createEvaluation, getPractice, practiceKey } from "@/api/practice";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { OutcomeBadge, PercentBar } from "@/features/training/components/OutcomeBadge";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { candidateName, formatPercent, formatPoints } from "@/types/exam";
import { PRACTICE_LIMITS, type Evaluation, type PracticeDetail } from "@/types/practice";

const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

type Mode = "account" | "manual";

/** Chấm 1 người theo checklist của kỳ thực hành. Lưu xong chấm tiếp người khác ngay trên trang. */
export function PracticeEvaluatePage() {
  const canManage = useCanManageTraining();
  const surveyId = Number(useParams().surveyId);
  const { data, isLoading, error } = useQuery({
    queryKey: practiceKey(surveyId),
    queryFn: () => getPractice(surveyId),
    enabled: canManage && Number.isInteger(surveyId),
  });

  if (!canManage) return <Navigate to="/training" replace />;

  return (
    <PageShell>
      <div className="mx-auto max-w-3xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to={`/training/practice/${surveyId}`}
          className="inline-flex min-h-[2.5rem] max-w-full items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4 shrink-0" />
          <span className="truncate">{data ? `${data.code} · ${data.name}` : "Kỳ đánh giá thực hành"}</span>
        </Link>
        {isLoading && <p className="py-16 text-center text-sm text-slate-400">Đang tải...</p>}
        {!isLoading && !data && (
          <p className="py-16 text-center text-sm text-red-600">
            {getErrorDetail(error) ?? "Không tải được kỳ đánh giá. Vui lòng tải lại trang."}
          </p>
        )}
        {data &&
          (data.status !== "published" || data.archived_at || data.is_closed ? (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <Icon name="lock" className="mx-auto h-8 w-8 text-amber-600" />
              <p className="mt-3 text-sm text-slate-700">
                {data.archived_at
                  ? "Kỳ đã bị xóa nên không đánh giá được."
                  : data.is_closed
                    ? "Kỳ đang bị khóa. Mở khóa rồi mới đánh giá được."
                    : "Kỳ còn là Bản nháp. Công khai kỳ rồi mới đánh giá được."}
              </p>
              <Link
                to={`/training/practice/${data.id}`}
                className="mt-4 inline-flex min-h-[2.5rem] items-center font-medium text-brand-700 hover:underline"
              >
                Mở cấu hình kỳ
              </Link>
            </div>
          ) : (
            <Evaluator practice={data} />
          ))}
      </div>
    </PageShell>
  );
}

function Evaluator({ practice }: { practice: PracticeDetail }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mode, setMode] = useState<Mode>("account");
  const [userId, setUserId] = useState("");
  const [personName, setPersonName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [achieved, setAchieved] = useState<Set<number>>(new Set());
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState<Evaluation | null>(null);

  const people = useQuery({ queryKey: ["exam-candidate-options"], queryFn: listCandidateOptions });
  const departments = useQuery({ queryKey: ["departments"], queryFn: listDepartments });
  const options = (people.data ?? []).map((c) => ({
    value: String(c.id),
    label: candidateName(c),
    description: [c.position_title, c.department_name].filter(Boolean).join(" · ") || c.username,
    keywords: c.username,
  }));
  const pickedUser = people.data?.find((c) => String(c.id) === userId);
  const pickedDepartment = departments.data?.find((d) => String(d.id) === departmentId);

  const personErrors =
    mode === "account"
      ? [!userId && "Chọn tài khoản được đánh giá"]
      : [!personName.trim() && "Nhập họ tên người được đánh giá", !departmentId && "Chọn cơ sở / phòng ban"];
  const personError = personErrors.find(Boolean) || null;
  const personLabel =
    mode === "account" && pickedUser
      ? candidateName(pickedUser)
      : personName.trim();
  const personDetail =
    mode === "account" && pickedUser
      ? [pickedUser.position_title, pickedUser.department_name].filter(Boolean).join(" · ")
      : (pickedDepartment?.name ?? "");

  const score = practice.criteria.reduce((sum, c) => sum + (achieved.has(c.id) ? Math.round(c.points * 100) : 0), 0) / 100;
  const percent = practice.total_points ? Math.floor((score * 1000) / practice.total_points) / 10 : 0;
  const passed = practice.total_points > 0 && score * 100 >= practice.pass_percent * practice.total_points;

  const mutation = useMutation({
    mutationFn: () =>
      createEvaluation(practice.id, {
        ...(mode === "account"
          ? { user_id: Number(userId) }
          : { person_name: personName.trim(), department_id: Number(departmentId) }),
        achieved_ids: [...achieved],
        note: note.trim() || undefined,
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: EXAM_RESULTS_KEY });
      queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
      queryClient.invalidateQueries({ queryKey: practiceKey(practice.id) });
      setSaved(result);
      setStep(3);
      toast.success(`Đã lưu kết quả của ${personLabel}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không lưu được kết quả. Vui lòng thử lại."),
  });

  function resetScores() {
    setAchieved(new Set());
    setNote("");
    setSaved(null);
  }
  function nextPerson() {
    resetScores();
    setUserId("");
    setPersonName("");
    setTried(false);
    setStep(1);
  }
  function toggle(id: number) {
    const next = new Set(achieved);
    if (!next.delete(id)) next.add(id);
    setAchieved(next);
  }

  return (
    <>
      <h1 className="mb-1 mt-2 text-xl font-bold text-slate-900">Đánh giá thực hành</h1>
      <ol className="mb-4 flex items-center gap-2 text-sm sm:mb-6" aria-label="Các bước">
        {[
          { n: 1, label: "Người được đánh giá" },
          { n: 2, label: "Chấm tiêu chí" },
        ].map((s) => (
          <li key={s.n} className="flex items-center gap-2">
            {s.n > 1 && <span aria-hidden className="h-px w-6 bg-slate-300" />}
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                step >= s.n ? "bg-brand-700 text-white" : "bg-slate-200 text-slate-500"
              }`}
              aria-current={step === s.n ? "step" : undefined}
            >
              {step > s.n ? <Icon name="check" className="h-3.5 w-3.5" /> : s.n}
            </span>
            <span className={step === s.n ? "font-medium text-slate-900" : "text-slate-500"}>{s.label}</span>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div role="radiogroup" aria-label="Cách chọn người" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:max-w-sm">
            {(
              [
                ["account", "Chọn tài khoản"],
                ["manual", "Nhập tay"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={`min-h-[2.5rem] rounded-lg px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  mode === value ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-brand-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "account" ? (
            <div className="mt-4">
              <label htmlFor="eval-user" className="mb-1 block text-sm font-medium text-slate-700">
                Tài khoản được đánh giá <span className="text-red-500">*</span>
              </label>
              <SearchSelect
                id="eval-user"
                value={userId}
                onChange={setUserId}
                options={options}
                emptyLabel="Chọn tài khoản"
                placeholder="Gõ tên, tài khoản..."
                loading={people.isLoading}
              />
              {people.isError && <p className="mt-1 text-xs text-red-600">Không tải được danh sách tài khoản.</p>}
              <p className="mt-1 text-xs text-slate-500">Người chưa có tài khoản thì chọn Nhập tay.</p>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="eval-name" className="mb-1 block text-sm font-medium text-slate-700">
                  Họ tên <span className="text-red-500">*</span>
                </label>
                <input
                  id="eval-name"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  maxLength={PRACTICE_LIMITS.personName}
                  placeholder="Họ tên người được đánh giá"
                  autoComplete="off"
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="eval-department" className="mb-1 block text-sm font-medium text-slate-700">
                  Cơ sở / phòng ban <span className="text-red-500">*</span>
                </label>
                <select
                  id="eval-department"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className={fieldClass}
                >
                  <option value="">Chọn cơ sở / phòng ban</option>
                  {(departments.data ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                {departments.isError && <p className="mt-1 text-xs text-red-600">Không tải được danh sách cơ sở.</p>}
              </div>
            </div>
          )}

          {tried && personError && <p className="mt-3 text-sm text-red-600">{personError}</p>}
          <Button
            onClick={() => {
              setTried(true);
              if (!personError) setStep(2);
            }}
            className="mt-4 w-full sm:w-auto"
          >
            Tiếp tục
            <Icon name="arrow-right" className="h-4 w-4" />
          </Button>
        </section>
      )}

      {step >= 2 && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <Icon name="users" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900">{personLabel}</span>
            <span className="block truncate text-xs text-slate-500">
              {personDetail || (mode === "manual" ? "Nhập tay" : "")}
              {mode === "manual" && personDetail && " · Nhập tay"}
            </span>
          </span>
          {step === 2 && (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[2.5rem] shrink-0 rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Đổi người
            </button>
          )}
        </div>
      )}

      {step === 2 && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
              <h2 className="font-semibold text-slate-900">Tiêu chí ({practice.criteria.length})</h2>
              <button
                type="button"
                onClick={() =>
                  setAchieved(achieved.size === practice.criteria.length ? new Set() : new Set(practice.criteria.map((c) => c.id)))
                }
                className="min-h-[2.5rem] shrink-0 rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                {achieved.size === practice.criteria.length ? "Bỏ chọn hết" : "Đạt tất cả"}
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {practice.criteria.map((c, index) => {
                const on = achieved.has(c.id);
                return (
                  <li key={c.id}>
                    <label
                      className={`flex min-h-[3.25rem] cursor-pointer items-start gap-3 px-4 py-3 transition-colors ${
                        on ? "bg-brand-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(c.id)}
                        className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
                      />
                      <span className="min-w-0 flex-1 text-sm text-slate-900 [overflow-wrap:anywhere]">
                        <span className="mr-1 tabular-nums text-slate-400">{index + 1}.</span>
                        {c.content}
                      </span>
                      <span className={`shrink-0 text-sm font-medium tabular-nums ${on ? "text-brand-700" : "text-slate-400"}`}>
                        {formatPoints(c.points)} điểm
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-slate-200 p-4">
              <label htmlFor="eval-note" className="mb-1 block text-sm font-medium text-slate-700">
                Nhận xét
              </label>
              <textarea
                id="eval-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={PRACTICE_LIMITS.note}
                rows={2}
                placeholder="Không bắt buộc"
                className={`${fieldClass} resize-y`}
              />
            </div>
          </section>

          <div className="sticky bottom-0 z-10 -mx-4 mt-4 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] sm:mx-0 sm:rounded-2xl sm:border">
            <div className="flex items-center gap-3" aria-live="polite">
              <strong className={`text-xl font-extrabold tabular-nums ${passed ? "text-emerald-700" : "text-red-600"}`}>
                {formatPercent(percent)}
              </strong>
              <span className="min-w-0 flex-1">
                <PercentBar percent={percent} passPercent={practice.pass_percent} passed={passed} />
                <span className="mt-1 block text-xs text-slate-500">
                  {formatPoints(score)}/{formatPoints(practice.total_points)} điểm · cần {practice.pass_percent}%
                </span>
              </span>
              <OutcomeBadge passed={passed} />
            </div>
            <Button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="mt-3 min-h-[3rem] w-full !text-base">
              {mutation.isPending ? "Đang lưu..." : "Lưu kết quả"}
            </Button>
          </div>
        </>
      )}

      {step === 3 && saved && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
          <p className={`text-4xl font-extrabold tabular-nums ${saved.passed ? "text-emerald-700" : "text-red-600"}`}>
            {formatPercent(saved.percent)}
          </p>
          <div className="mt-2 flex justify-center">
            <OutcomeBadge passed={saved.passed} />
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {formatPoints(saved.score)}/{formatPoints(saved.total_points)} điểm · đạt{" "}
            {saved.items.filter((i) => i.achieved).length}/{saved.items.length} tiêu chí
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Chấm nhiều lần thì Kết quả đánh giá lấy lần tốt nhất của người này.
          </p>
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            <Button onClick={nextPerson}>
              <Icon name="plus" className="h-4 w-4" />
              Đánh giá người khác
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                resetScores();
                setStep(2);
              }}
            >
              <Icon name="refresh" className="h-4 w-4" />
              Chấm lại người này
            </Button>
            <Link
              to="/training/results"
              className="inline-flex min-h-[2.5rem] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Icon name="chart" className="h-4 w-4" />
              Xem kết quả
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
