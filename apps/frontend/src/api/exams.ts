import { apiClient } from "@/api/client";
import type {
  Answers,
  Candidate,
  ExamDetail,
  ExamGenerateInput,
  ExamGenerateResult,
  ExamKind,
  ExamPage,
  ExamResultRow,
  ExamResultSummary,
  ExamSettings,
  ExamStatus,
  ExamSummary,
  MyExam,
  MyExamDetail,
} from "@/types/exam";

const BASE = "/training/exams";

export const EXAMS_KEY = ["exams"];
export const MY_EXAMS_KEY = ["my-exams"];
export const MY_RESULTS_KEY = ["my-exam-results"];
export const EXAM_RESULTS_KEY = ["exam-results"];
export const myExamKey = (id: number) => ["my-exam", id];
export const examKey = (id: number) => ["exam", id];

export interface ListExamsParams {
  search?: string;
  category_id?: number;
  status?: ExamStatus;
  kind?: ExamKind;
  page: number;
  page_size: number;
}

export async function listExams(params: ListExamsParams): Promise<ExamPage> {
  const { data } = await apiClient.get<ExamPage>(BASE, { params });
  return data;
}

export async function getExam(id: number): Promise<ExamDetail> {
  const { data } = await apiClient.get<ExamDetail>(`${BASE}/${id}`);
  return data;
}

export async function generateExams(payload: ExamGenerateInput): Promise<ExamGenerateResult> {
  const { data } = await apiClient.post<ExamGenerateResult>(BASE, payload);
  return data;
}

export async function updateExam(id: number, payload: ExamSettings): Promise<ExamSummary> {
  const { data } = await apiClient.put<ExamSummary>(`${BASE}/${id}`, payload);
  return data;
}

export async function deleteExam(id: number): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`);
}

export async function cloneExam(id: number): Promise<ExamSummary> {
  const { data } = await apiClient.post<ExamSummary>(`${BASE}/${id}/clone`);
  return data;
}

export async function saveExamPoints(
  id: number,
  questions: { id: number; points: number | null }[],
): Promise<ExamSummary> {
  const { data } = await apiClient.put<ExamSummary>(`${BASE}/${id}/points`, { questions });
  return data;
}

export async function listCandidateOptions(): Promise<Candidate[]> {
  const { data } = await apiClient.get<Candidate[]>(`${BASE}/candidate-options`);
  return data;
}

export async function saveExamCandidates(id: number, userIds: number[]): Promise<ExamSummary> {
  const { data } = await apiClient.put<ExamSummary>(`${BASE}/${id}/candidates`, { user_ids: userIds });
  return data;
}

// ---------- Người thi: đề của chính mình ----------
const MY_BASE = "/training/my-exams";

/** Đề thi được giao cho tài khoản hiện tại */
export async function listMyExams(): Promise<MyExam[]> {
  const { data } = await apiClient.get<MyExam[]>(MY_BASE);
  return data;
}

/** Mọi đề mình đã thi xong, mới nhất trước */
export async function listMyResults(): Promise<MyExam[]> {
  const { data } = await apiClient.get<MyExam[]>(`${MY_BASE}/results`);
  return data;
}

export async function getMyExam(id: number): Promise<MyExamDetail> {
  const { data } = await apiClient.get<MyExamDetail>(`${MY_BASE}/${id}`);
  return data;
}

/** Bắt đầu tính giờ; đã bắt đầu rồi thì trả bài đang làm dở */
export async function startMyExam(id: number): Promise<MyExamDetail> {
  const { data } = await apiClient.post<MyExamDetail>(`${MY_BASE}/${id}/start`);
  return data;
}

/** Lưu các câu vừa đổi. finished = bài đã kết thúc, câu vừa gửi không được tính */
export async function saveMyAnswers(id: number, answers: Answers): Promise<{ finished: boolean }> {
  const { data } = await apiClient.put<{ finished: boolean }>(`${MY_BASE}/${id}/answers`, { answers });
  return data;
}

/** stop = dừng thi, nộp giấy trắng */
export async function submitMyExam(id: number, answers: Answers, stop: boolean): Promise<MyExamDetail> {
  const { data } = await apiClient.post<MyExamDetail>(`${MY_BASE}/${id}/submit`, { answers, stop });
  return data;
}

// ---------- Người quản lý: kết quả đánh giá ----------
export async function listExamResults(): Promise<ExamResultSummary[]> {
  const { data } = await apiClient.get<ExamResultSummary[]>("/training/results");
  return data;
}

export async function getExamResults(id: number): Promise<ExamResultRow[]> {
  const { data } = await apiClient.get<ExamResultRow[]>(`/training/results/${id}`);
  return data;
}

/** Bổ sung câu hỏi cùng danh mục cho đề đang thiếu */
export async function fillExam(id: number): Promise<ExamSummary> {
  const { data } = await apiClient.post<ExamSummary>(`${BASE}/${id}/fill`);
  return data;
}
