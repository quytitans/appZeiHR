import type { EmployeeStatus, PositionLevel } from "@/types/personnel";
import type { QuestionCategory, QuestionDifficulty, QuestionOption, QuestionType } from "@/types/training";

/** Khớp exam_schemas.py ở backend - sửa thì sửa cả 2 */
export const EXAM_LIMITS = { name: 200, perDifficulty: 100, questions: 300, exams: 50, points: 1000, minutes: 600 };

/** theory: đề lý thuyết (mã LT...) · practice: đánh giá thực hành (mã TH..., chưa làm) */
export type ExamKind = "theory" | "practice";
export const EXAM_KINDS: ExamKind[] = ["theory", "practice"];
export const EXAM_KIND_LABELS: Record<ExamKind, string> = { theory: "Lý thuyết", practice: "Thực hành" };

export type ExamStatus = "draft" | "published";
export const EXAM_STATUSES: ExamStatus[] = ["draft", "published"];
export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = { draft: "Bản nháp", published: "Công khai" };
/** Người thi có thấy đề không, theo trạng thái */
export const EXAM_STATUS_HINTS: Record<ExamStatus, string> = {
  draft: "Người thi chưa thấy đề này.",
  published: "Người thi thấy đề này trong Đào tạo nội bộ và làm bài được.",
};

export const DEFAULT_PASS_PERCENT = 50;
export const DEFAULT_MINUTES = 30;

export interface ExamSummary {
  id: number;
  /** Mã tự sinh theo loại đề, vd LT0001, TH0002 */
  code: string;
  kind: ExamKind;
  name: string;
  category: QuestionCategory;
  status: ExamStatus;
  /** Đạt khi đúng từ bao nhiêu % tổng điểm */
  pass_percent: number;
  /** Thời gian làm bài */
  duration_minutes: number;
  /** Ngày cuối được bắt đầu làm bài (hết ngày, giờ VN), yyyy-mm-dd. null = đề cũ chưa đặt hạn */
  due_date: string | null;
  is_overdue: boolean;
  created_at: string;
  difficulty_counts: Record<QuestionDifficulty, number>;
  question_count: number;
  /** Số câu đề phải có, question_count ít hơn = đang thiếu câu */
  target_question_count: number;
  total_points: number;
  /** Số câu chưa cấu hình điểm */
  unscored_count: number;
  candidate_count: number;
}

/** submitted: nộp bài · stopped: dừng thi, nộp giấy trắng · timed_out: hết giờ tự nộp */
export type AttemptEnd = "submitted" | "stopped" | "timed_out";

/** Kết quả đã chốt của 1 bài làm */
export interface AttemptResult {
  end_reason: AttemptEnd;
  /** % tổng điểm, làm tròn xuống 1 số lẻ */
  percent: number;
  correct_count: number;
  question_count: number;
  score: number;
  total_points: number;
  pass_percent: number;
  passed: boolean;
  seconds_used: number;
  submitted_at: string;
}

/** Đề thi hiện cho người thi: không có câu hỏi, đáp án */
export interface MyExam
  extends Pick<
    ExamSummary,
    "id" | "code" | "kind" | "name" | "category" | "question_count" | "total_points" | "pass_percent" | "duration_minutes" | "due_date" | "is_overdue"
  > {
  /** Đã bắt đầu, chưa nộp */
  in_progress: boolean;
  result: AttemptResult | null;
}

/** Câu hỏi khi đang làm bài - không bao giờ kèm đáp án đúng */
export interface AttemptQuestion {
  id: number;
  content: string;
  type: QuestionType;
  options: string[];
}

/** id câu -> vị trí các phương án đã chọn */
export type Answers = Record<number, number[]>;

/** questions / answers / remaining_seconds chỉ có khi đang làm bài */
export interface MyExamDetail extends MyExam {
  questions: AttemptQuestion[];
  answers: Answers;
  remaining_seconds: number | null;
}

export interface ExamResultSummary {
  exam: ExamSummary;
  /** Số người phải thi */
  total: number;
  in_progress: number;
  passed: number;
  failed: number;
}

export interface ExamResultRow {
  user: Candidate;
  state: "not_started" | "in_progress" | "done";
  result: AttemptResult | null;
}

export interface ExamPage {
  items: ExamSummary[];
  total: number;
}

export interface ExamGenerateInput extends Record<QuestionDifficulty, number> {
  name: string;
  category_id: number;
  exam_count: number;
  pass_percent: number;
  duration_minutes: number;
  due_date: string;
}

export interface ExamSettings {
  name: string;
  status: ExamStatus;
  target_question_count: number;
  pass_percent: number;
  duration_minutes: number;
  due_date: string | null;
}

export interface ExamGenerateResult {
  exams: ExamSummary[];
  /** Không đủ câu hỏi, đã chọn bù thế nào... Trống = đủ như yêu cầu */
  notices: string[];
}

/** Bản sao câu hỏi trong đề: sửa / xóa câu ở ngân hàng không ảnh hưởng */
export interface ExamQuestion {
  id: number;
  /** Mã câu gốc, null khi câu gốc đã bị xóa khỏi ngân hàng */
  question_code: string | null;
  content: string;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  options: QuestionOption[];
  points: number | null;
}

export interface Candidate {
  id: number;
  username: string;
  full_name: string | null;
  department_id: number | null;
  department_name: string | null;
  position_id: number | null;
  position_title: string | null;
  level: PositionLevel | null;
  work_status: EmployeeStatus | null;
  start_date: string | null;
  is_active: boolean;
}

export interface ExamDetail extends ExamSummary {
  questions: ExamQuestion[];
  candidates: Candidate[];
}

export const candidateName = (c: Candidate) => c.full_name ?? c.username;

/** Chỉ giữ chữ số; ô số của trình duyệt cho gõ cả "e", "-", "." */
export const digitsOnly = (value: string) => value.replace(/\D/g, "").slice(0, 3);

export const passPercentError = (value: string) =>
  Number(value) >= 1 && Number(value) <= 100 ? null : "Nhập từ 1 đến 100";

export const minutesError = (value: string) =>
  Number(value) >= 1 && Number(value) <= EXAM_LIMITS.minutes ? null : `Nhập từ 1 đến ${EXAM_LIMITS.minutes} phút`;

export const formatPercent = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

/** 754 -> "12 phút 34 giây" */
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes > 0 && `${minutes} phút`, (rest > 0 || !minutes) && `${rest} giây`].filter(Boolean).join(" ");
}

export const formatPoints = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
