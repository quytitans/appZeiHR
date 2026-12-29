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
  surveyKey,
  SURVEYS_KEY,
} from "@/api/exams";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { ExamSummary } from "@/types/exam";

/** Thao tác trên 1 đề (nhân bản, xóa, khôi phục) dùng chung cho danh sách, Lưu trữ và trang chi tiết.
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
  const [dialog, setDialog] = useState<{ kind: "delete" | "restore"; exam: ExamSummary } | null>(null);
  const close = () => setDialog(null);

  function refreshLists(exam?: ExamSummary) {
    queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
    if (exam) queryClient.invalidateQueries({ queryKey: surveyKey(exam.survey.id) });
    queryClient.invalidateQueries({ queryKey: EXAM_ARCHIVE_INFO_KEY });
    queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
  }

  const cloneMutation = useMutation({
    mutationFn: (exam: ExamSummary) => cloneExam(exam.id),
    onSuccess: (copy) => {
      refreshLists(copy);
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
    onSettled: (_, __, exam) => {
      close();
      refreshLists(exam);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (exam: ExamSummary) => restoreExam(exam.id),
    onSuccess: (_, exam) => {
      toast.success(`Đã khôi phục ${exam.code} về kỳ ${exam.survey.code}`);
      queryClient.invalidateQueries({ queryKey: examKey(exam.id) });
      onRestored?.();
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không khôi phục được đề thi. Vui lòng thử lại."),
    onSettled: (_, __, exam) => {
      close();
      refreshLists(exam);
    },
  });

  let dialogs: ReactNode = null;
  if (dialog?.kind === "delete")
    dialogs = (
      <ConfirmDialog
        tone="danger"
        title={`Xóa đề thi ${dialog.exam.code}?`}
        message={
          <>
            <span className="line-clamp-3 font-medium text-slate-700 [overflow-wrap:anywhere]">{dialog.exam.name}</span>
            <span className="mt-1 block">
              Đề chuyển vào Lưu trữ, không còn được giao cho người thi của kỳ {dialog.exam.survey.code}. Ai đang làm dở
              vẫn được làm nốt, kết quả đã thi còn nguyên.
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
              {dialog.exam.survey.archived
                ? `Đề trở về kỳ ${dialog.exam.survey.code}, nhưng kỳ này đang nằm trong Lưu trữ: khôi phục cả kỳ thì người thi mới thấy.`
                : dialog.exam.survey.status === "published" && dialog.exam.is_ready
                  ? `Đề trở về kỳ ${dialog.exam.survey.code} đang công khai và được giao cho người thi ngay.`
                  : `Đề trở về kỳ ${dialog.exam.survey.code}.`}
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
    restore: (exam: ExamSummary) => setDialog({ kind: "restore", exam }),
    remove: (exam: ExamSummary) => setDialog({ kind: "delete", exam }),
  };
}
