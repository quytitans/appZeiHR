import { apiClient } from "@/api/client";
import type { ResultPeopleFilters } from "@/types/exam";
import type { Evaluation, EvaluationInput, PracticeDetail, PracticeInput, PracticeRow } from "@/types/practice";

const BASE = "/training/practice";

export const practiceKey = (id: number) => ["practice", id];

export async function getPractice(id: number): Promise<PracticeDetail> {
  const { data } = await apiClient.get<PracticeDetail>(`${BASE}/${id}`);
  return data;
}

export async function createPractice(payload: PracticeInput): Promise<PracticeDetail> {
  const { data } = await apiClient.post<PracticeDetail>(BASE, payload);
  return data;
}

/** Đã có lượt chấm: không đổi tiêu chí, điểm, % đạt được (409) */
export async function updatePractice(id: number, payload: PracticeInput): Promise<PracticeDetail> {
  const { data } = await apiClient.put<PracticeDetail>(`${BASE}/${id}`, payload);
  return data;
}

export async function createEvaluation(id: number, payload: EvaluationInput): Promise<Evaluation> {
  const { data } = await apiClient.post<Evaluation>(`${BASE}/${id}/evaluations`, payload);
  return data;
}

/** Mỗi người được chấm 1 dòng (lượt tốt nhất) kèm mọi lượt */
export async function getPracticeResults(id: number, params: ResultPeopleFilters): Promise<PracticeRow[]> {
  const { data } = await apiClient.get<PracticeRow[]>(`/training/results/practice/${id}`, { params });
  return data;
}
