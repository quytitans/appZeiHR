import { apiClient } from "@/api/client";
import { saveBlob } from "@/api/documents";
import type {
  BulkResult,
  Question,
  QuestionCategory,
  QuestionCategoryWithCount,
  QuestionDifficulty,
  QuestionImportPreview,
  QuestionImportResult,
  QuestionInput,
  QuestionPage,
  QuestionType,
} from "@/types/training";

export interface ListQuestionsParams {
  search?: string;
  category_id?: number;
  difficulty?: QuestionDifficulty;
  type?: QuestionType;
  page: number;
  page_size: number;
}

export async function listQuestions(params: ListQuestionsParams): Promise<QuestionPage> {
  const { data } = await apiClient.get<QuestionPage>("/training/questions", { params });
  return data;
}

export async function createQuestion(payload: QuestionInput): Promise<Question> {
  const { data } = await apiClient.post<Question>("/training/questions", payload);
  return data;
}

export async function updateQuestion(id: number, payload: QuestionInput): Promise<Question> {
  const { data } = await apiClient.put<Question>(`/training/questions/${id}`, payload);
  return data;
}

export async function deleteQuestion(id: number): Promise<void> {
  await apiClient.delete(`/training/questions/${id}`);
}

export async function bulkDeleteQuestions(ids: number[]): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>("/training/questions/bulk-delete", { ids });
  return data;
}

export async function bulkUpdateQuestions(payload: {
  ids: number[];
  category_id?: number;
  difficulty?: QuestionDifficulty;
}): Promise<BulkResult> {
  const { data } = await apiClient.post<BulkResult>("/training/questions/bulk-update", payload);
  return data;
}

export async function listQuestionCategories(): Promise<QuestionCategoryWithCount[]> {
  const { data } = await apiClient.get<QuestionCategoryWithCount[]>("/training/question-categories");
  return data;
}

export async function createQuestionCategory(name: string): Promise<QuestionCategory> {
  const { data } = await apiClient.post<QuestionCategory>("/training/question-categories", { name });
  return data;
}

export async function renameQuestionCategory(id: number, name: string): Promise<QuestionCategory> {
  const { data } = await apiClient.put<QuestionCategory>(`/training/question-categories/${id}`, { name });
  return data;
}

export async function deleteQuestionCategory(
  id: number,
): Promise<{ moved_count: number; default_category_name: string }> {
  const { data } = await apiClient.delete(`/training/question-categories/${id}`);
  return data;
}

export async function downloadQuestionTemplate(): Promise<void> {
  const { data } = await apiClient.get<Blob>("/training/questions/import-template", { responseType: "blob" });
  saveBlob(data, "mau-nhap-cau-hoi.xlsx");
}

async function postFile<T>(url: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post<T>(url, form);
  return data;
}

export const previewQuestionImport = (file: File) =>
  postFile<QuestionImportPreview>("/training/questions/import/preview", file);

export const importQuestions = (file: File) => postFile<QuestionImportResult>("/training/questions/import", file);
