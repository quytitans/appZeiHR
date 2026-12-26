import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import {
  cloneExam,
  deleteExam,
  EXAM_ARCHIVE_INFO_KEY,
  examKey,
  EXAMS_KEY,
  MY_EXAMS_KEY,
  restoreExam,
} from "@/api/exams";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExamCandidatesModal } from "@/features/training/components/ExamCandidatesModal";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { ExamSummary } from "@/types/exam";

/** Thao tác trên 1 đề (người thi, nhân bản, xóa, khôi phục) dùng chung cho danh sách, Lưu trữ và trang chi tiết.
 *  `dialogs` phải được render trong trang. */
export function useExamActions({
  onCloned,
  onDeleted,
  onRestored,
}: {
  onCloned?: (copy: ExamSummary) => void;
  onDeleted?: () => void;
  onRestored?: () => void;
} = {}) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<{ kind: "candidates" | "delete" | "restore"; exam: ExamSummary } | null>(null);
  const close = () => setDialog(null);

  function refreshLists() {
    queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: EXAM_ARCHIVE_INFO_KEY });
    queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
  }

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
      toast.success(`Đã chuyển ${exam.code} vào Lưu trữ`);
      onDeleted?.();
      queryClient.removeQueries({ queryKey: examKey(exam.id) });
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được đề thi. Vui lòng thử lại."),
    onSettled: () => {
      close();
      refreshLists();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (exam: ExamSummary) => restoreExam(exam.id),
    onSuccess: (_, exam) => {
      toast.success(`Đã khôi phục ${exam.code} về Ngân hàng đề thi`);
      queryClient.invalidateQueries({ queryKey: examKey(exam.id) });
      onRestored?.();
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không khôi phục được đề thi. Vui lòng thử lại."),
    onSettled: () => {
      close();
      refreshLists();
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
              Đề chuyển vào Lưu trữ, người thi không thấy đề nữa. Ai đang làm dở vẫn được làm nốt, kết quả đã thi còn
              nguyên.
            </span>
          </>
        }
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate(dialog.exam)}
        onCancel={close}
      />
    );

  else if (dialog?.kind === "restore")
    dialogs = (
      <ConfirmDialog
        title={`Khôi phục ${dialog.exam.code}?`}
        message={
          <>
            <span className="line-clamp-3 font-medium text-slate-700 [overflow-wrap:anywhere]">{dialog.exam.name}</span>
            <span className="mt-1 block">
              {dialog.exam.status === "published" && !dialog.exam.is_overdue
                ? "Đề đang ở trạng thái Công khai và còn hạn nên người thi sẽ thấy lại ngay."
                : "Đề trở về Ngân hàng đề thi, giữ nguyên trạng thái lúc xóa."}
            </span>
          </>
        }
        confirmLabel="Khôi phục"
        loading={restoreMutation.isPending}
        onConfirm={() => restoreMutation.mutate(dialog.exam)}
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
    restore: (exam: ExamSummary) => setDialog({ kind: "restore", exam }),
    remove: (exam: ExamSummary) => setDialog({ kind: "delete", exam }),
  };
}
