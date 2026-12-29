import { Icon } from "@/components/ui/Icon";
import { optionLetter, type QuestionOption, type QuestionType } from "@/types/training";

/** Đáp án của 1 câu hỏi bất kỳ loại nào: phương án trắc nghiệm, hoặc gợi ý đáp án của câu tự luận.
 *  Chỉ dùng ở màn quản trị, KHÔNG dùng ở màn làm bài. */
export function QuestionAnswer({
  question: { type, options, sample_answer },
}: {
  question: { type: QuestionType | null; options: QuestionOption[]; sample_answer: string | null };
}) {
  if (type !== "essay") return <QuestionOptionList options={options} />;
  return (
    <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-slate-700">
      <span className="font-medium text-brand-700">Gợi ý đáp án: </span>
      <span className="whitespace-pre-line [overflow-wrap:anywhere]">
        {sample_answer ?? "chưa có, người chấm tự đánh giá câu trả lời."}
      </span>
    </p>
  );
}

/** Phương án của 1 câu hỏi, đáp án đúng được đánh dấu. Chỉ dùng ở màn quản trị, KHÔNG dùng ở màn làm bài. */
export function QuestionOptionList({ options }: { options: QuestionOption[] }) {
  return (
    <ul className="mt-2 space-y-1">
      {options.map((option, index) => (
        <li
          key={index}
          className={`flex items-start gap-2 rounded-lg px-2 py-1 text-sm ${
            option.is_correct ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600"
          }`}
        >
          <span className="w-4 shrink-0">{optionLetter(index)}.</span>
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option.content}</span>
          {option.is_correct && (
            <>
              <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="sr-only">Đáp án đúng</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
