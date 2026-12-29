export type QuestionDifficulty = "easy" | "medium" | "hard";

export const QUESTION_DIFFICULTIES: QuestionDifficulty[] = ["easy", "medium", "hard"];
export const QUESTION_DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  easy: "Dễ",
  medium: "Trung bình",
  hard: "Khó",
};

/** essay = tự luận: người thi gõ câu trả lời, người quản lý chấm tay Đạt / Không đạt */
export type QuestionType = "single" | "multiple" | "true_false" | "essay";

export const QUESTION_TYPES: QuestionType[] = ["single", "multiple", "true_false", "essay"];
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single: "1 đáp án",
  multiple: "Nhiều đáp án",
  true_false: "Đúng / Sai",
  essay: "Tự luận",
};

export interface QuestionOption {
  content: string;
  is_correct: boolean;
}

export const optionLetter = (index: number) => String.fromCharCode(65 + index);

/** Khớp MIN_OPTIONS / MAX_OPTIONS / check_options ở backend (modules/training/service.py) - sửa thì sửa cả 2 */
export const MAX_OPTIONS = 6;
export const OPTION_RULES = { single: { min: 2 }, multiple: { min: 3 } };

export const trueFalseOptions = (answer: boolean): QuestionOption[] => [
  { content: "Đúng", is_correct: answer },
  { content: "Sai", is_correct: !answer },
];

/** Câu báo lỗi nếu phương án trắc nghiệm chưa đủ để chấm được; null = hợp lệ. Dòng trống đã được bỏ trước khi gọi. */
export function checkChoiceOptions(type: "single" | "multiple", options: QuestionOption[]): string | null {
  const { min } = OPTION_RULES[type];
  if (options.some((o) => !o.content)) return "Đáp án đúng đang đánh dấu ở phương án chưa có nội dung";
  if (options.length < min) return `Vui lòng nhập ít nhất ${min} phương án`;
  const keys = options.map((o) => o.content.normalize("NFC").toLowerCase().split(/\s+/).join(" "));
  if (new Set(keys).size !== keys.length) return "Các phương án không được trùng nhau";
  const correct = options.filter((o) => o.is_correct).length;
  if (type === "single") return correct === 1 ? null : "Vui lòng đánh dấu 1 đáp án đúng";
  if (correct < 2) return "Vui lòng đánh dấu ít nhất 2 đáp án đúng";
  return correct < options.length ? null : "Phải có ít nhất 1 phương án sai";
}

export interface QuestionCategory {
  id: number;
  name: string;
  /** Danh mục "Khác": không sửa/xóa được, nhận câu hỏi của danh mục bị xóa */
  is_default: boolean;
}

export interface QuestionCategoryWithCount extends QuestionCategory {
  /** Mọi loại */
  question_count: number;
  /** Chỉ câu trắc nghiệm */
  difficulty_counts: Record<QuestionDifficulty, number>;
  essay_count: number;
}

export interface Question {
  id: number;
  /** Mã tự sinh, vd CH0001 */
  code: string;
  content: string;
  category: QuestionCategory;
  difficulty: QuestionDifficulty;
  type: QuestionType;
  options: QuestionOption[];
  /** Chỉ câu tự luận: gợi ý đáp án cho người chấm */
  sample_answer: string | null;
}

export interface QuestionInput {
  content: string;
  category_id: number;
  difficulty: QuestionDifficulty;
  type: QuestionType;
  options: QuestionOption[];
  sample_answer: string | null;
}

export interface QuestionPage {
  items: Question[];
  total: number;
}

export interface QuestionImportRow {
  row_number: number;
  content: string;
  category: string;
  is_new_category: boolean;
  difficulty: QuestionDifficulty | null;
  type: QuestionType | null;
  options: QuestionOption[];
  sample_answer: string | null;
  status: "new" | "exists" | "error";
  message: string | null;
}

export interface QuestionImportPreview {
  rows: QuestionImportRow[];
  new_categories: string[];
}

export interface QuestionImportResult {
  created: number;
  skipped: number;
  errors: number;
}

/** Kết quả thao tác hàng loạt: số dòng đã xử lý + dòng bị bỏ qua kèm lý do */
export interface BulkResult {
  done: number;
  skipped: { code: string; reason: string }[];
}
