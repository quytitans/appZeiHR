import { apiClient } from "@/api/client";
import type {
  Answers,
  Candidate,
  ExamArchiveInfo,
  ExamDetail,
  ExamGenerateInput,
  ExamGenerateResult,
  ExamKind,
  ExamPage,
  ExamResultRow,
  ExamResultSummary,
  ExamReview,
  ExamSettings,
  ExamStatus,
  ExamSummary,
  MyExam,
  MyExamDetail,
  ResultPeopleFilters,
} from "@/types/exam";

const BASE = "/training/exams";

export const EXAMS_KEY = ["exams"];
export const EXAM_ARCHIVE_INFO_KEY = ["exam-archive-info"];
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
  /** true = các đề trong Lưu trữ */
  archived?: boolean;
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

/** Xóa = chuyển vào Lưu trữ, bài làm và kết quả vẫn còn */
export async function deleteExam(id: number): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`);
}

/** null = không có quyền xem Lưu trữ */
export async function getExamArchiveInfo(): Promise<ExamArchiveInfo | null> {
  const { data } = await apiClient.get<ExamArchiveInfo | null>(`${BASE}/archive-info`);
  return data;
}

/** Chỉ System Admin */
export async function restoreExam(id: number): Promise<ExamSummary> {
  const { data } = await apiClient.post<ExamSummary>(`${BASE}/${id}/restore`);
  return data;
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

/** Bắt đầu tính giờ hoặc thi lại; đang làm dở thì trả bài đang có */
export async function startMyExam(id: number): Promise<MyExamDetail> {
  const { data } = await apiClient.post<MyExamDetail>(`${MY_BASE}/${id}/start`);
  return data;
}

interface AnswersPayload {
  answers: Answers;
  attempt_no: number | null;
  /** Số lần rời màn hình kể từ lần gửi trước */
  leaves: number;
}

/** Lưu các câu vừa đổi. finished = bài đã kết thúc, câu vừa gửi không được tính */
export async function saveMyAnswers(id: number, payload: AnswersPayload): Promise<{ finished: boolean }> {
  const { data } = await apiClient.put<{ finished: boolean }>(`${MY_BASE}/${id}/answers`, payload);
  return data;
}

/** stop = dừng thi, nộp giấy trắng */
export async function submitMyExam(id: number, payload: AnswersPayload & { stop: boolean }): Promise<MyExamDetail> {
  const { data } = await apiClient.post<MyExamDetail>(`${MY_BASE}/${id}/submit`, payload);
  return data;
}

/** Bài đã làm kèm đáp án đúng. Còn thi lại được mà không gửi confirm thì API từ chối; xem rồi là hết được thi lại */
export async function reviewMyExam(id: number, attemptNo: number | null, confirm: boolean): Promise<ExamReview> {
  const { data } = await apiClient.post<ExamReview>(`${MY_BASE}/${id}/review`, { attempt_no: attemptNo, confirm });
  return data;
}

// ---------- Người quản lý: kết quả đánh giá ----------
export interface ListResultsParams extends ResultPeopleFilters {
  search?: string;
  category_id?: number;
}

export async function listExamResults(params: ListResultsParams): Promise<ExamResultSummary[]> {
  const { data } = await apiClient.get<ExamResultSummary[]>("/training/results", { params });
  return data;
}

/** Mọi người có mặt trong trang kết quả, để dựng bộ lọc */
export async function listResultPeople(): Promise<Candidate[]> {
  const { data } = await apiClient.get<Candidate[]>("/training/results/people");
  return data;
}

export async function getExamResults(id: number, params: ResultPeopleFilters): Promise<ExamResultRow[]> {
  const { data } = await apiClient.get<ExamResultRow[]>(`/training/results/${id}`, { params });
  return data;
}

/** Bổ sung câu hỏi cùng danh mục cho đề đang thiếu */
export async function fillExam(id: number): Promise<ExamSummary> {
  const { data } = await apiClient.post<ExamSummary>(`${BASE}/${id}/fill`);
  return data;
}
