import type { Candidate, ExamStatus, PersonSurvey, SurveySummary } from "@/types/exam";

/** Khớp practice_schemas.py ở backend - sửa thì sửa cả 2 */
export const PRACTICE_LIMITS = { criteria: 100, criterion: 500, note: 2000, personName: 255 };

export interface Criterion {
  id: number;
  content: string;
  points: number;
}

export interface PracticeDetail extends SurveySummary {
  category: { id: number; name: string } | null;
  criteria: Criterion[];
  total_points: number;
}

export interface PracticeInput {
  name: string;
  category_id: number;
  pass_percent: number;
  status: ExamStatus;
  /** id có = tiêu chí đã có, không có = tiêu chí mới */
  criteria: { id?: number; content: string; points: number }[];
}

export interface EvaluationInput {
  user_id?: number;
  person_name?: string;
  department_id?: number;
  achieved_ids: number[];
  note?: string;
}

export interface Evaluation {
  id: number;
  score: number;
  total_points: number;
  percent: number;
  pass_percent: number;
  passed: boolean;
  note: string | null;
  evaluator_name: string | null;
  created_at: string;
  items: { content: string; points: number; achieved: boolean }[];
}

/** 1 người được chấm trong kỳ: result = lượt tốt nhất */
export interface PracticeRow {
  key: string;
  user: Candidate | null;
  person_name: string;
  department_name: string | null;
  position_title: string | null;
  result: Evaluation;
  /** Cũ trước */
  evaluations: Evaluation[];
}

/** 1 kỳ thực hành chính mình đã được chấm */
export interface MyPractice {
  survey: PersonSurvey["survey"];
  category: { id: number; name: string } | null;
  row: PracticeRow;
}

/** Danh mục của kỳ thực hành - tách riêng khỏi danh mục câu hỏi */
export interface PracticeCategory {
  id: number;
  name: string;
  is_default: boolean;
  survey_count: number;
}
