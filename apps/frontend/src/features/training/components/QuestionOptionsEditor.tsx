import { Icon } from "@/components/ui/Icon";
import { MAX_OPTIONS, OPTION_RULES, optionLetter, type QuestionOption, type QuestionType } from "@/types/training";

const MAX_LENGTH = 500;

/** Dấu chọn đáp án đúng: tròn = chỉ 1 đáp án, vuông = nhiều đáp án */
function CorrectMark({ checked, round }: { checked: boolean; round: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-6 items-center justify-center border-2 transition-colors ${round ? "rounded-full" : "rounded-md"} ${
        checked ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white"
      }`}
    >
      {checked && <Icon name="check" className="h-4 w-4" />}
    </span>
  );
}

/** Đúng / Sai: phương án do hệ thống sinh, chỉ cần chọn đáp án */
export function TrueFalseEditor({ value, onChange }: { value: boolean | null; onChange: (value: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="Đáp án đúng" className="grid grid-cols-2 gap-3">
      {[true, false].map((answer) => (
        <button
          key={String(answer)}
          type="button"
          role="radio"
          aria-checked={value === answer}
          onClick={() => onChange(answer)}
          className={`flex min-h-[3rem] items-center gap-3 rounded-lg border px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            value === answer ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-700"
          }`}
        >
          <CorrectMark checked={value === answer} round />
          {answer ? "Đúng" : "Sai"}
        </button>
      ))}
    </div>
  );
}

/** Các dòng phương án của câu trắc nghiệm; chạm vào dấu bên trái để đánh dấu đáp án đúng */
export function ChoiceEditor({
  type,
  options,
  onChange,
}: {
  type: Exclude<QuestionType, "true_false">;
  options: QuestionOption[];
  onChange: (options: QuestionOption[]) => void;
}) {
  const single = type === "single";
  const toggle = (index: number) =>
    onChange(
      options.map((option, i) => {
        if (i === index) return { ...option, is_correct: single || !option.is_correct };
        return single ? { ...option, is_correct: false } : option;
      }),
    );

  return (
    <>
      <ul className="space-y-2">
        {options.map((option, index) => {
          const letter = optionLetter(index);
          return (
            <li key={index} className="flex items-center gap-1">
              <button
                type="button"
                role={single ? "radio" : "checkbox"}
                aria-checked={option.is_correct}
                aria-label={`Phương án ${letter} là đáp án đúng`}
                title="Đánh dấu đáp án đúng"
                onClick={() => toggle(index)}
                className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <CorrectMark checked={option.is_correct} round={single} />
              </button>
              <div
                className={`flex min-w-0 flex-1 items-center rounded-lg border pl-3 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/30 ${
                  option.is_correct ? "border-brand-300 bg-brand-50" : "border-slate-300 bg-white"
                }`}
              >
                <span className="text-sm font-medium text-slate-500">{letter}</span>
                <input
                  value={option.content}
                  onChange={(e) =>
                    onChange(options.map((o, i) => (i === index ? { ...o, content: e.target.value } : o)))
                  }
                  onKeyDown={(e) => {
                    // Đang gõ phương án mà bấm Enter thì không gửi form khi chưa xong
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  maxLength={MAX_LENGTH}
                  placeholder={`Phương án ${letter}`}
                  aria-label={`Nội dung phương án ${letter}`}
                  className="w-full min-w-0 rounded-lg bg-transparent px-2 py-2 text-sm focus:outline-none"
                />
              </div>
              {options.length > OPTION_RULES[type].min && (
                <button
                  type="button"
                  title="Bỏ phương án"
                  aria-label={`Bỏ phương án ${letter}`}
                  onClick={() => onChange(options.filter((_, i) => i !== index))}
                  className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {options.length < MAX_OPTIONS && (
        <button
          type="button"
          onClick={() => onChange([...options, { content: "", is_correct: false }])}
          className="mt-1 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <Icon name="plus" className="h-4 w-4" />
          Thêm phương án
        </button>
      )}
    </>
  );
}
