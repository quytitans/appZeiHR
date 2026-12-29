import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { addSurveyExams, createSurvey, EXAMS_KEY, MY_EXAMS_KEY, surveyKey, SURVEYS_KEY } from "@/api/exams";
import { listQuestionCategories } from "@/api/training";
import { Button } from "@/components/ui/Button";
import { DateInput, toIsoDate } from "@/components/ui/DateInput";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { DifficultyBadge } from "@/features/training/components/DifficultyBadge";
import { ExamRetakeField } from "@/features/training/components/ExamRetakeField";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  DEFAULT_MINUTES,
  DEFAULT_PASS_PERCENT,
  digitsOnly,
  EXAM_LIMITS,
  minutesError,
  passPercentError,
  type ExamGenerateResult,
  type SurveySummary,
} from "@/types/exam";
import { QUESTION_DIFFICULTIES, QUESTION_DIFFICULTY_LABELS, type QuestionDifficulty } from "@/types/training";

const FORM_ID = "survey-exams-form";

const fieldClass = (invalid: boolean) =>
  `w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;

/** Không truyền survey: tạo kỳ khảo sát mới (tên, cấu hình thi) kèm 1 hoặc nhiều đề.
 *  Có survey: sinh thêm đề vào kỳ đó (chỉ danh mục, số câu, số đề).
 *  Thiếu câu thì hiện kết quả kèm thông báo trước khi đóng. */
export function SurveyExamsModal({
  survey,
  onClose,
  onDone,
}: {
  survey?: SurveySummary;
  onClose: () => void;
  /** Tạo xong (kể cả sau khi xem thông báo thiếu câu) */
  onDone?: (result: ExamGenerateResult) => void;
}) {
  const queryClient = useQueryClient();
  const adding = !!survey;
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [counts, setCounts] = useState<Record<QuestionDifficulty, string>>({ easy: "", medium: "", hard: "" });
  const [examCount, setExamCount] = useState("1");
  const [passPercent, setPassPercent] = useState(String(DEFAULT_PASS_PERCENT));
  const [minutes, setMinutes] = useState(String(DEFAULT_MINUTES));
  const [dueDate, setDueDate] = useState("");
  const [allowRetake, setAllowRetake] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<ExamGenerateResult | null>(null);

  const { data: categories = [], isError: categoriesFailed } = useQuery({
    queryKey: ["question-categories"],
    queryFn: listQuestionCategories,
    staleTime: 0, // số câu còn trong danh mục phải đúng hiện tại
  });
  const category = categories.find((c) => String(c.id) === categoryId);

  const numbers = {
    easy: Number(counts.easy) || 0,
    medium: Number(counts.medium) || 0,
    hard: Number(counts.hard) || 0,
  };
  const total = numbers.easy + numbers.medium + numbers.hard;
  const exams = Number(examCount) || 0;
  const today = toIsoDate(new Date());
  const errors = {
    name: adding || name.trim() ? null : "Vui lòng nhập tên kỳ khảo sát",
    category: !categoryId
      ? "Vui lòng chọn danh mục"
      : category?.question_count === 0
        ? "Danh mục này chưa có câu hỏi nào"
        : null,
    counts:
      total === 0
        ? "Vui lòng nhập số câu cho ít nhất 1 độ khó"
        : Object.values(numbers).some((n) => n > EXAM_LIMITS.perDifficulty)
          ? `Mỗi độ khó tối đa ${EXAM_LIMITS.perDifficulty} câu`
          : null,
    exams: exams >= 1 && exams <= EXAM_LIMITS.exams ? null : `Nhập từ 1 đến ${EXAM_LIMITS.exams} đề`,
    minutes: adding ? null : minutesError(minutes),
    pass: adding ? null : passPercentError(passPercent),
    due: adding
      ? null
      : !dueDate
        ? "Vui lòng chọn hạn làm bài"
        : dueDate < today
          ? "Hạn làm bài phải từ hôm nay trở đi"
          : null,
  };
  const FOCUS: Record<keyof typeof errors, string> = {
    name: "exam-name",
    category: "exam-category",
    counts: "exam-easy",
    exams: "exam-count",
    minutes: "exam-minutes",
    pass: "exam-pass",
    due: "exam-due",
  };

  const mutation = useMutation({
    mutationFn: () => {
      const questions = { category_id: Number(categoryId), ...numbers, exam_count: exams };
      return survey
        ? addSurveyExams(survey.id, questions)
        : createSurvey({
            ...questions,
            name: name.trim(),
            pass_percent: Number(passPercent),
            duration_minutes: Number(minutes),
            due_date: dueDate,
            allow_retake: allowRetake,
          });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
      queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
      queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
      queryClient.invalidateQueries({ queryKey: surveyKey(data.survey.id) });
      if (data.notices.length) {
        setResult(data);
        return;
      }
      toast.success(
        survey
          ? `Đã thêm ${data.exams.length} đề vào ${survey.code}`
          : `Đã tạo kỳ ${data.survey.code} với ${data.exams.length} đề`,
      );
      onClose();
      onDone?.(data);
    },
    onError: (err) =>
      toast.error(
        getErrorDetail(err) ??
          (survey ? "Không thêm được đề. Vui lòng thử lại." : "Không tạo được kỳ khảo sát. Vui lòng thử lại."),
      ),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const invalid = (Object.keys(errors) as (keyof typeof errors)[]).find((key) => errors[key]);
    if (invalid) document.getElementById(FOCUS[invalid])?.focus();
    else if (!mutation.isPending) mutation.mutate();
  }

  const errorText = (key: keyof typeof errors) =>
    submitted &&
    errors[key] && (
      <p id={`exam-${key}-error`} className="mt-1 text-xs text-red-600">
        {errors[key]}
      </p>
    );
  const invalidProps = (key: keyof typeof errors) => ({
    "aria-invalid": submitted && !!errors[key],
    "aria-describedby": submitted && errors[key] ? `exam-${key}-error` : undefined,
    className: fieldClass(submitted && !!errors[key]),
  });

  if (result) {
    const perExam = result.exams[0].question_count;
    return (
      <Modal
        title={survey ? `Đã thêm ${result.exams.length} đề` : `Đã tạo kỳ ${result.survey.code}`}
        onClose={() => {
          onClose();
          onDone?.(result);
        }}
        footer={
          <Button
            onClick={() => {
              onClose();
              onDone?.(result);
            }}
          >
            Đóng
          </Button>
        }
      >
        <div role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="flex items-center gap-2 font-medium">
            <Icon name="alert" className="h-4 w-4 shrink-0" />
            Không đủ câu hỏi
          </p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            {result.notices.map((notice) => (
              <li key={notice}>{notice}</li>
            ))}
          </ul>
        </div>
        <p className="mt-4 text-sm text-slate-600">
          Mỗi đề có <strong className="text-slate-900">{perExam} câu</strong>
          {perExam < total && ` thay vì ${total} câu`}.
        </p>
        <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {result.exams.map((exam) => (
            <li key={exam.id}>
              <Link
                to={`/training/exams/${exam.id}`}
                className="flex min-h-[2.75rem] items-center gap-3 px-3 py-2 text-sm hover:bg-brand-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <span className="shrink-0 tabular-nums text-slate-500">{exam.code}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{exam.name}</span>
                <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      </Modal>
    );
  }

  return (
    <Modal
      title={survey ? `Thêm đề vào ${survey.code}` : "Tạo kỳ khảo sát"}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form={FORM_ID} disabled={mutation.isPending}>
            {mutation.isPending ? "Đang tạo..." : survey ? (exams > 1 ? `Thêm ${exams} đề` : "Thêm đề") : "Tạo kỳ khảo sát"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4">
        {survey ? (
          <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-700">
            Đề mới dùng cấu hình thi của kỳ <strong className="[overflow-wrap:anywhere]">{survey.name}</strong>. Tên đề
            tự đánh số tiếp theo các đề đang có.
          </p>
        ) : (
        <div>
          <label htmlFor="exam-name" className="mb-1 block text-sm font-medium text-slate-700">
            Tên kỳ khảo sát <span className="text-red-500">*</span>
          </label>
          <input
            id="exam-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={EXAM_LIMITS.name}
            placeholder="Nhập tên kỳ khảo sát"
            autoFocus
            {...invalidProps("name")}
          />
          {errorText("name")}
        </div>
        )}
        <div>
          <label htmlFor="exam-category" className="mb-1 block text-sm font-medium text-slate-700">
            Danh mục <span className="text-red-500">*</span>
          </label>
          <select
            id="exam-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            {...invalidProps("category")}
          >
            <option value="">Chọn danh mục</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.question_count} câu)
              </option>
            ))}
          </select>
          {categoriesFailed && <p className="mt-1 text-xs text-red-600">Không tải được danh mục. Vui lòng mở lại.</p>}
          {errorText("category")}
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">
            Số câu hỏi mỗi đề <span className="text-red-500">*</span>
          </legend>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {QUESTION_DIFFICULTIES.map((level) => {
              const available = category?.difficulty_counts[level];
              const short = available !== undefined && numbers[level] > available;
              return (
                <div key={level}>
                  <label htmlFor={`exam-${level}`} className="mb-1 block">
                    <DifficultyBadge difficulty={level} />
                  </label>
                  <input
                    id={`exam-${level}`}
                    inputMode="numeric"
                    value={counts[level]}
                    onChange={(e) => setCounts({ ...counts, [level]: digitsOnly(e.target.value) })}
                    placeholder="0"
                    aria-label={`Số câu ${QUESTION_DIFFICULTY_LABELS[level]}`}
                    {...invalidProps("counts")}
                  />
                  {available !== undefined && (
                    <p className={`mt-1 text-xs ${short ? "font-medium text-amber-700" : "text-slate-500"}`}>
                      {short ? `Chỉ có ${available} câu` : `Có ${available} câu`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {errorText("counts")}
          {!!category && QUESTION_DIFFICULTIES.some((l) => numbers[l] > category.difficulty_counts[l]) && (
            <p className="mt-2 text-xs text-slate-500">
              Độ khó nào thiếu câu sẽ được chọn bù bằng độ khó khác trong cùng danh mục.
            </p>
          )}
        </fieldset>
        <div className={`grid items-start gap-2 sm:gap-3 ${survey ? "grid-cols-1 sm:max-w-[10rem]" : "grid-cols-3"}`}>
          <div>
            <label htmlFor="exam-count" className="mb-1 block text-sm font-medium text-slate-700">
              Số đề <span className="text-red-500">*</span>
            </label>
            <input
              id="exam-count"
              inputMode="numeric"
              value={examCount}
              onChange={(e) => setExamCount(digitsOnly(e.target.value))}
              aria-label="Số lượng đề cần tạo"
              {...invalidProps("exams")}
            />
            {errorText("exams")}
          </div>
          {!survey && (
          <>
          <div>
            <label htmlFor="exam-minutes" className="mb-1 block text-sm font-medium text-slate-700">
              Số phút <span className="text-red-500">*</span>
            </label>
            <input
              id="exam-minutes"
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(digitsOnly(e.target.value))}
              aria-label="Thời gian làm bài, phút"
              {...invalidProps("minutes")}
            />
            {errorText("minutes")}
          </div>
          <div>
            <label htmlFor="exam-pass" className="mb-1 block text-sm font-medium text-slate-700">
              Đạt từ (%) <span className="text-red-500">*</span>
            </label>
            <input
              id="exam-pass"
              inputMode="numeric"
              value={passPercent}
              onChange={(e) => setPassPercent(digitsOnly(e.target.value))}
              {...invalidProps("pass")}
            />
            {errorText("pass")}
          </div>
          </>
          )}
        </div>
        {!errors.exams && (
          <p className="-mt-2 text-xs text-slate-500">
            {survey
              ? "Câu hỏi được chọn ngẫu nhiên cho từng đề."
              : "Đề tên “<tên kỳ> - Đề 01”, “- Đề 02”..., câu hỏi chọn ngẫu nhiên cho từng đề. Mỗi lượt thi, người thi nhận ngẫu nhiên 1 đề; thi lại thì ưu tiên đề chưa làm."}
          </p>
        )}
        {!survey && (
        <>
        <div>
          <label htmlFor="exam-due" className="mb-1 block text-sm font-medium text-slate-700">
            Hạn làm bài <span className="text-red-500">*</span>
          </label>
          <DateInput
            id="exam-due"
            label="Hạn làm bài"
            value={dueDate}
            onChange={setDueDate}
            min={today}
            inputClassName="py-2"
            error={submitted && !!errors.due}
            errorId="exam-due-error"
          />
          {errorText("due") || <p className="mt-1 text-xs text-slate-500">Làm được đến hết ngày này.</p>}
        </div>
        <ExamRetakeField value={allowRetake} onChange={setAllowRetake} />
        </>
        )}
      </form>
    </Modal>
  );
}
