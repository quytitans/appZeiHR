import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { cloneExam, deleteExam, examKey, EXAMS_KEY, MY_EXAMS_KEY } from "@/api/exams";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExamCandidatesModal } from "@/features/training/components/ExamCandidatesModal";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { ExamSummary } from "@/types/exam";

/** Thao tác trên 1 đề (người thi, nhân bản, xóa) dùng chung cho danh sách và trang chi tiết.
 *  `dialogs` phải được render trong trang. */
export function useExamActions({
  onCloned,
  onDeleted,
}: {
  onCloned?: (copy: ExamSummary) => void;
  onDeleted?: () => void;
} = {}) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<{ kind: "candidates" | "delete"; exam: ExamSummary } | null>(null);
  const close = () => setDialog(null);

  const cloneMutation = useMutation({
    mutationFn: (exam: ExamSummary) => cloneExam(exam.id),
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
      toast.success(`Đã nhân bản thành ${copy.code}`);
      onCloned?.(copy);
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không nhân bản được đề thi. Vui lòng thử lại."),
  });

  const deleteMutation = useMutation({
    mutationFn: (exam: ExamSummary) => deleteExam(exam.id),
    onSuccess: (_, exam) => {
      toast.success("Đã xóa đề thi");
      onDeleted?.();
      queryClient.removeQueries({ queryKey: examKey(exam.id) });
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được đề thi. Vui lòng thử lại."),
    onSettled: () => {
      close();
      queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
      queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
    },
  });

  let dialogs: ReactNode = null;
  if (dialog?.kind === "candidates") dialogs = <ExamCandidatesModal exam={dialog.exam} onClose={close} />;
  else if (dialog?.kind === "delete")
    dialogs = (
      <ConfirmDialog
        tone="danger"
        title={`Xóa đề thi ${dialog.exam.code}?`}
        message={
          <>
            <span className="line-clamp-3 font-medium text-slate-700 [overflow-wrap:anywhere]">{dialog.exam.name}</span>
            <span className="mt-1 block">
              Bài làm, kết quả thi, điểm và danh sách người thi của đề cũng mất vĩnh viễn. Câu hỏi trong ngân hàng không bị
              xóa.
            </span>
          </>
        }
        confirmLabel="Xóa"
        confirmPhrase="XÓA"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate(dialog.exam)}
        onCancel={close}
      />
    );

  return {
    dialogs,
    cloning: cloneMutation.isPending,
    clone: (exam: ExamSummary) => {
      if (!cloneMutation.isPending) cloneMutation.mutate(exam);
    },
    editCandidates: (exam: ExamSummary) => setDialog({ kind: "candidates", exam }),
    remove: (exam: ExamSummary) => setDialog({ kind: "delete", exam }),
  };
}
