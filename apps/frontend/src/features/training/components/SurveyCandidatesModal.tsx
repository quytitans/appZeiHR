import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import {
  getSurvey,
  listCandidateOptions,
  MY_EXAMS_KEY,
  saveSurveyCandidates,
  surveyKey,
  SURVEYS_KEY,
} from "@/api/exams";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CandidatePicker } from "@/features/training/components/CandidatePicker";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { SurveySummary } from "@/types/exam";

/** Chọn tài khoản được thi trong kỳ: lọc theo thuộc tính rồi chọn cả nhóm, lọc tiếp nhóm khác thì cộng dồn */
export function SurveyCandidatesModal({ survey, onClose }: { survey: SurveySummary; onClose: () => void }) {
  const queryClient = useQueryClient();
  /** null = chưa sửa gì, đang theo danh sách đã lưu */
  const [edited, setEdited] = useState<Set<number> | null>(null);

  const people = useQuery({ queryKey: ["exam-candidate-options"], queryFn: listCandidateOptions, staleTime: 0 });
  const detail = useQuery({ queryKey: surveyKey(survey.id), queryFn: () => getSurvey(survey.id), staleTime: 0 });
  const options = useMemo(() => people.data ?? [], [people.data]);

  // Người đã lưu nhưng nay bị khóa / nghỉ việc không còn trong danh sách chọn -> tự rời danh sách khi lưu lại
  const saved = useMemo(() => {
    const eligible = new Set(options.map((c) => c.id));
    return new Set((detail.data?.candidates ?? []).map((c) => c.id).filter((id) => eligible.has(id)));
  }, [options, detail.data]);
  // Đã làm bài thì không bỏ ra được (backend cũng luôn giữ lại)
  const attempted = useMemo(() => new Set(detail.data?.attempted_user_ids ?? []), [detail.data]);
  const dropped = (detail.data?.candidates ?? []).filter((c) => !saved.has(c.id) && !attempted.has(c.id)).length;
  const fixed = (id: number) => attempted.has(id) && saved.has(id);
  const selected = edited ?? saved;

  const mutation = useMutation({
    mutationFn: () => saveSurveyCandidates(survey.id, [...selected]),
    onSuccess: ({ candidate_count }) => {
      queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
      queryClient.invalidateQueries({ queryKey: surveyKey(survey.id) });
      queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
      toast.success(candidate_count ? `Đã lưu ${candidate_count} người thi` : "Đã bỏ hết người thi");
      onClose();
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["exam-candidate-options"] });
      toast.error(getErrorDetail(err) ?? "Không lưu được danh sách người thi. Vui lòng thử lại.");
    },
  });

  const loading = people.isLoading || detail.isLoading;
  const failed = people.isError || detail.isError;

  return (
    <Modal
      title={`Người thi: ${survey.name}`}
      onClose={onClose}
      size="xl"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button
            type="button"
            onClick={() => mutation.mutate()}
            disabled={loading || failed || (!edited && !dropped) || mutation.isPending}
          >
            {mutation.isPending ? "Đang lưu..." : `Lưu ${selected.size} người`}
          </Button>
        </>
      }
    >
      {loading && <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>}
      {failed && (
        <p className="py-10 text-center text-sm text-red-600">Không tải được danh sách tài khoản. Vui lòng mở lại.</p>
      )}
      {!loading && !failed && (
        <>
          {dropped > 0 && (
            <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
              {dropped} người đã chọn trước đây nay bị khóa tài khoản hoặc nghỉ việc, bấm Lưu để bỏ khỏi danh sách.
            </p>
          )}
          <CandidatePicker options={options} selected={selected} onChange={setEdited} isFixed={fixed} />
        </>
      )}
    </Modal>
  );
}
