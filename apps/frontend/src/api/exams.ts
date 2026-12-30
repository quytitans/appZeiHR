import { apiClient } from "@/api/client";
import { saveBlob } from "@/api/documents";
import type { BulkResult } from "@/types/training";
import type {
  Answers,
  EssayAttempt,
  Essays,
  GradingQueueItem,
  PersonResult,
  Candidate,
  ExamArchiveInfo,
  ExamDetail,
  ExamGenerateResult,
  ExamKind,
  ExamPage,
  ExamResultRow,
  ExamResultSummary,
  ExamReview,
  ExamSettings,
  ExamSummary,
  MyExam,
  MyExamDetail,
  QuestionCountsInput,
  ResultPeopleFilters,
  SurveyCreateInput,
  SurveyDetail,
  SurveyPage,
  SurveySettings,
  SurveySummary,
} from "@/types/exam";
import type { MyPractice } from "@/types/practice";

const BASE = "/training/exams";

export const EXAMS_KEY = ["exams"];
export const EXAM_ARCHIVE_INFO_KEY = ["exam-archive-info"];
export const MY_EXAMS_KEY = ["my-exams"];
export const MY_RESULTS_KEY = ["my-exam-results"];
export const EXAM_RESULTS_KEY = ["exam-results"];
export const myExamKey = (id: number) => ["my-exam", id];
export const examKey = (id: number) => ["exam", id];
export const SURVEYS_KEY = ["exam-surveys"];
export const surveyKey = (id: number) => ["exam-survey", id];

export interface ListExamsParams {
  search?: string;
  category_id?: number;
  survey_id?: number;
  kind?: ExamKind;
  /** yyyy-mm-dd, ngày tạo đề, tính trọn ngày */
  created_from?: string;
  created_to?: string;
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

export async function updateExam(id: number, payload: ExamSettings): Promise<ExamSummary> {
  const { data } = await apiClient.put<ExamSummary>(`${BASE}/${id}`, payload);
  return data;
}

/** Xóa = chuyển vào Lưu trữ, bài làm và kết quả vẫn còn */
export async function deleteExam(id: number): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`);
}

export async function bulkArchiveExams(ids: number[]): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>(`${BASE}/bulk-archive`, { ids });
  return data;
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

// ---------- Kỳ khảo sát ----------
const SURVEY_BASE = "/training/surveys";

export interface ListSurveysParams {
  search?: string;
  /** yyyy-mm-dd, tính trọn ngày */
  created_from?: string;
  created_to?: string;
  /** Kỳ có ít nhất 1 đề thuộc danh mục câu hỏi này */
  category_id?: number;
  /** Kỳ thực hành thuộc danh mục thực hành này (danh mục riêng) */
  practice_category_id?: number;
  archived?: boolean;
  page: number;
  page_size: number;
}

export async function listSurveys(params: ListSurveysParams): Promise<SurveyPage> {
  const { data } = await apiClient.get<SurveyPage>(SURVEY_BASE, { params });
  return data;
}

/** Tạo kỳ (Bản nháp) kèm các đề */
export async function createSurvey(payload: SurveyCreateInput): Promise<ExamGenerateResult> {
  const { data } = await apiClient.post<ExamGenerateResult>(SURVEY_BASE, payload);
  return data;
}

export async function getSurvey(id: number): Promise<SurveyDetail> {
  const { data } = await apiClient.get<SurveyDetail>(`${SURVEY_BASE}/${id}`);
  return data;
}

export async function updateSurvey(id: number, payload: SurveySettings): Promise<SurveySummary> {
  const { data } = await apiClient.put<SurveySummary>(`${SURVEY_BASE}/${id}`, payload);
  return data;
}

/** Sinh thêm đề vào kỳ */
export async function addSurveyExams(id: number, payload: QuestionCountsInput): Promise<ExamGenerateResult> {
  const { data } = await apiClient.post<ExamGenerateResult>(`${SURVEY_BASE}/${id}/exams`, payload);
  return data;
}

export async function listCandidateOptions(): Promise<Candidate[]> {
  const { data } = await apiClient.get<Candidate[]>(`${SURVEY_BASE}/candidate-options`);
  return data;
}

export async function saveSurveyCandidates(id: number, userIds: number[]): Promise<SurveySummary> {
  const { data } = await apiClient.put<SurveySummary>(`${SURVEY_BASE}/${id}/candidates`, { user_ids: userIds });
  return data;
}

/** Xóa = chuyển cả kỳ kèm các đề vào Lưu trữ */
export async function deleteSurvey(id: number): Promise<void> {
  await apiClient.delete(`${SURVEY_BASE}/${id}`);
}

export async function bulkArchiveSurveys(ids: number[]): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>(`${SURVEY_BASE}/bulk-archive`, { ids });
  return data;
}

export async function bulkSetSurveyStatus(ids: number[], status: SurveySummary["status"]): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>(`${SURVEY_BASE}/bulk-status`, { ids, status });
  return data;
}

/** Khóa: không ai bắt đầu thi / thi lại được, kết quả đã có vẫn xem được */
export async function setSurveyLock(id: number, closed: boolean): Promise<SurveySummary> {
  const { data } = await apiClient.put<SurveySummary>(`${SURVEY_BASE}/${id}/lock`, { closed });
  return data;
}

/** Chỉ System Admin */
export async function restoreSurvey(id: number): Promise<SurveySummary> {
  const { data } = await apiClient.post<SurveySummary>(`${SURVEY_BASE}/${id}/restore`);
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

/** Các kỳ thực hành mình đã được chấm */
export const MY_PRACTICE_KEY = ["my-practice-results"];
export async function listMyPractice(): Promise<MyPractice[]> {
  const { data } = await apiClient.get<MyPractice[]>(`${MY_BASE}/practice`);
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
  essays: Essays;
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
  /** yyyy-mm-dd, theo ngày thực hiện (lần đầu công khai), tính trọn ngày */
  performed_from?: string;
  performed_to?: string;
  /** false = kỳ đang dùng, true = kỳ đã xóa (trong Lưu trữ) */
  archived?: boolean;
  /** Chỉ lấy 1 kỳ (làm mới riêng kỳ đó) */
  survey_id?: number;
}

export async function listExamResults(params: ListResultsParams): Promise<ExamResultSummary[]> {
  const { data } = await apiClient.get<ExamResultSummary[]>("/training/results", { params });
  return data;
}

export const GRADING_QUEUE_KEY = [...EXAM_RESULTS_KEY, "grading-queue"];

/** Kỳ còn bài tự luận chờ chấm, không theo bộ lọc nào */
export async function getGradingQueue(): Promise<GradingQueueItem[]> {
  const { data } = await apiClient.get<GradingQueueItem[]>("/training/results/grading-queue");
  return data;
}

/** Xem theo nhân sự: mỗi người kèm mọi kỳ đã tham gia và kết quả */
export async function listResultsByPerson(params: Omit<ListResultsParams, "search">): Promise<PersonResult[]> {
  const { data } = await apiClient.get<PersonResult[]>("/training/results/by-person", { params });
  return data;
}

export const essaysKey = (surveyId: number, userId: number) => ["exam-essays", surveyId, userId];

/** Câu tự luận + câu trả lời của 1 người trong kỳ, lượt chờ chấm trước */
export async function getEssays(surveyId: number, userId: number): Promise<EssayAttempt[]> {
  const { data } = await apiClient.get<EssayAttempt[]>(`/training/results/${surveyId}/essays/${userId}`);
  return data;
}

/** Chấm (hoặc chấm lại) 1 câu tự luận */
export async function gradeEssay(
  surveyId: number,
  attemptId: number,
  questionId: number,
  passed: boolean,
): Promise<EssayAttempt> {
  const { data } = await apiClient.put<EssayAttempt>(
    `/training/results/${surveyId}/attempts/${attemptId}/essays/${questionId}`,
    { passed },
  );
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

/** Excel kết quả các kỳ đã chọn, cùng bộ lọc người đang bật (số liệu khớp màn hình) */
export const exportExamResults = (surveyIds: number[], filters: ResultPeopleFilters) =>
  downloadResults("/training/results/export", "survey_id", surveyIds, filters);

/** Excel kết quả các nhân sự đã chọn (key của PersonResult), cùng bộ lọc đang bật */
export const exportPeopleResults = (keys: string[], filters: Omit<ListResultsParams, "search">) =>
  downloadResults("/training/results/by-person/export", "key", keys, filters);

async function downloadResults(url: string, name: string, values: (string | number)[], filters: object): Promise<void> {
  // Lặp tham số survey_id=1&survey_id=2 (FastAPI đọc danh sách kiểu này, không đọc survey_id[]=)
  const params = new URLSearchParams();
  for (const value of values) params.append(name, String(value));
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== "") params.append(key, String(value));
  const { data, headers } = await apiClient.get<Blob>(url, { params, responseType: "blob" });
  const match = /filename\*=UTF-8''([^;]+)/.exec(String(headers["content-disposition"] ?? ""));
  saveBlob(data, match ? decodeURIComponent(match[1]) : "ket-qua-danh-gia.xlsx");
}
