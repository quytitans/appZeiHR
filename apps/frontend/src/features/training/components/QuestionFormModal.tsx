import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { createQuestion, updateQuestion } from "@/api/training";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ChoiceEditor, TrueFalseEditor } from "@/features/training/components/QuestionOptionsEditor";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  checkChoiceOptions,
  trueFalseOptions,
  type Question,
  type QuestionCategory,
  type QuestionDifficulty,
  type QuestionOption,
  type QuestionType,
} from "@/types/training";

const MAX_CONTENT = 2000;
const MAX_SAMPLE_ANSWER = 2000;
const FORM_ID = "question-form";
/** Số dòng phương án tự sinh khi tạo câu trắc nghiệm */
const DEFAULT_OPTIONS = 4;

const TYPE_HINTS: Record<QuestionType, string> = {
  single: "Đánh dấu 1 đáp án đúng.",
  multiple: "Đánh dấu tất cả đáp án đúng, ít nhất 2.",
  true_false: "Chọn đáp án của câu này.",
  essay: "Người thi tự gõ câu trả lời, người quản lý chấm Đạt / Không đạt ở Kết quả đánh giá.",
};

const emptyOptions = (): QuestionOption[] =>
  Array.from({ length: DEFAULT_OPTIONS }, () => ({ content: "", is_correct: false }));

const fieldClass = (invalid: boolean) =>
  `w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
    invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;

/** Thêm (không truyền question) hoặc sửa 1 câu hỏi */
export function QuestionFormModal({
  question,
  categories,
  onClose,
}: {
  question?: Question;
  categories: QuestionCategory[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [content, setContent] = useState(question?.content ?? "");
  const [categoryId, setCategoryId] = useState(question ? String(question.category.id) : "");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty | "">(question?.difficulty ?? "");
  const [type, setType] = useState<QuestionType>(question?.type ?? "single");
  // Giữ riêng 2 kiểu trả lời: đổi loại qua lại không mất phương án đã gõ
  const [choices, setChoices] = useState<QuestionOption[]>(
    question && (question.type === "single" || question.type === "multiple") ? question.options : emptyOptions,
  );
  const [sampleAnswer, setSampleAnswer] = useState(question?.sample_answer ?? "");
  const [answer, setAnswer] = useState<boolean | null>(
    question?.type === "true_false" ? question.options[0].is_correct : null,
  );
  const [submitted, setSubmitted] = useState(false);

  function changeType(next: QuestionType) {
    setType(next);
    if (next === "single") {
      // Nhiều đáp án -> 1 đáp án: chỉ giữ dấu đúng đầu tiên
      const first = choices.findIndex((o) => o.is_correct);
      setChoices(choices.map((o, i) => ({ ...o, is_correct: i === first })));
    } else if (next === "multiple" && choices.length < 3) {
      setChoices([...choices, { content: "", is_correct: false }]);
    }
  }

  // Dòng trống không đánh dấu đúng thì bỏ qua, không bắt nhập đủ 4 dòng
  const filled = choices
    .map((o) => ({ ...o, content: o.content.trim() }))
    .filter((o) => o.content || o.is_correct);

  const errors = {
    content: content.trim() ? null : "Vui lòng nhập nội dung câu hỏi",
    options:
      type === "essay"
        ? null
        : type === "true_false"
          ? answer === null
            ? "Vui lòng chọn Đúng hoặc Sai"
            : null
          : checkChoiceOptions(type, filled),
    category: categoryId ? null : "Vui lòng chọn danh mục",
    difficulty: difficulty ? null : "Vui lòng chọn độ khó",
  };

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        content: content.trim(),
        category_id: Number(categoryId),
        difficulty: difficulty as QuestionDifficulty,
        type,
        options: type === "essay" ? [] : type === "true_false" ? trueFalseOptions(answer === true) : filled,
        sample_answer: type === "essay" ? sampleAnswer.trim() || null : null,
      };
      return question ? updateQuestion(question.id, payload) : createQuestion(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["questions"] });
      queryClient.invalidateQueries({ queryKey: ["question-categories"] });
      toast.success(question ? "Đã lưu câu hỏi" : "Đã thêm câu hỏi");
      onClose();
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không lưu được câu hỏi. Vui lòng thử lại."),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const firstInvalid = (Object.keys(errors) as (keyof typeof errors)[]).find((key) => errors[key]);
    if (firstInvalid) document.getElementById(`question-${firstInvalid}`)?.focus();
    else if (!mutation.isPending) mutation.mutate();
  }

  const fieldProps = (key: keyof typeof errors) => {
    const invalid = submitted && !!errors[key];
    return {
      id: `question-${key}`,
      className: fieldClass(invalid),
      "aria-invalid": invalid,
      "aria-describedby": invalid ? `question-${key}-error` : undefined,
    };
  };
  const label = (key: keyof typeof errors, text: string) => (
    <label htmlFor={`question-${key}`} className="mb-1 block text-sm font-medium text-slate-700">
      {text} <span className="text-red-500">*</span>
    </label>
  );
  const errorText = (key: keyof typeof errors) =>
    submitted &&
    errors[key] && (
      <p id={`question-${key}-error`} className="mt-1 text-xs text-red-600">
        {errors[key]}
      </p>
    );

  return (
    <Modal
      title={question ? `Sửa câu hỏi ${question.code}` : "Thêm câu hỏi"}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form={FORM_ID} disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : question ? "Lưu" : "Thêm câu hỏi"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <p id="question-type-label" className="mb-1 text-sm font-medium text-slate-700">
            Loại câu hỏi <span className="text-red-500">*</span>
          </p>
          <div role="radiogroup" aria-labelledby="question-type-label" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-4">
            {QUESTION_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                onClick={() => changeType(t)}
                className={`min-h-[2.5rem] rounded-lg px-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  type === t ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
                }`}
              >
                {QUESTION_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>
        <div>
          {label("content", "Nội dung")}
          <textarea
            {...fieldProps("content")}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={3}
            maxLength={MAX_CONTENT}
            placeholder="Nhập nội dung câu hỏi"
            autoFocus
          />
          {errorText("content")}
        </div>
        {type === "essay" ? (
          <div>
            <label htmlFor="question-sample" className="block text-sm font-medium text-slate-700">
              Gợi ý đáp án <span className="font-normal text-slate-500">(không bắt buộc)</span>
            </label>
            <p className="mb-2 text-xs text-slate-500">{TYPE_HINTS.essay}</p>
            <textarea
              id="question-sample"
              value={sampleAnswer}
              onChange={(e) => setSampleAnswer(e.target.value)}
              rows={4}
              maxLength={MAX_SAMPLE_ANSWER}
              placeholder="Các ý cần có, để người chấm đối chiếu"
              className={fieldClass(false)}
            />
            <p className="mt-1 text-xs text-slate-500">
              Người thi không thấy khi đang làm bài, chỉ thấy khi xem lại bài đã chấm.
            </p>
          </div>
        ) : (
        <div id="question-options" tabIndex={-1} className="focus:outline-none">
          <p className="text-sm font-medium text-slate-700">
            Phương án trả lời <span className="text-red-500">*</span>
          </p>
          <p className="mb-2 text-xs text-slate-500">{TYPE_HINTS[type]}</p>
          {type === "true_false" ? (
            <TrueFalseEditor value={answer} onChange={setAnswer} />
          ) : (
            <ChoiceEditor type={type} options={choices} onChange={setChoices} />
          )}
          {errorText("options")}
        </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            {label("category", "Danh mục")}
            <select {...fieldProps("category")} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Chọn danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {errorText("category")}
          </div>
          <div>
            {label("difficulty", "Độ khó")}
            <select
              {...fieldProps("difficulty")}
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuestionDifficulty | "")}
            >
              <option value="">Chọn độ khó</option>
              {QUESTION_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {QUESTION_DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
            {errorText("difficulty")}
          </div>
        </div>
      </form>
    </Modal>
  );
}
