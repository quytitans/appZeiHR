import { QUESTION_DIFFICULTY_LABELS, type QuestionDifficulty } from "@/types/training";

/** Càng khó màu thương hiệu càng đậm */
const STYLES: Record<QuestionDifficulty, string> = {
  easy: "bg-slate-100 text-slate-600",
  medium: "bg-brand-100 text-brand-700",
  hard: "bg-brand-700 text-white",
};

export function DifficultyBadge({ difficulty }: { difficulty: QuestionDifficulty }) {
  return (
    <span
      className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[difficulty]}`}
    >
      {QUESTION_DIFFICULTY_LABELS[difficulty]}
    </span>
  );
}
