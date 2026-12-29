import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import {
  deleteSurvey,
  EXAM_ARCHIVE_INFO_KEY,
  EXAM_RESULTS_KEY,
  EXAMS_KEY,
  MY_EXAMS_KEY,
  restoreSurvey,
  surveyKey,
  SURVEYS_KEY,
} from "@/api/exams";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SurveyCandidatesModal } from "@/features/training/components/SurveyCandidatesModal";
import { SurveyExamsModal } from "@/features/training/components/SurveyExamsModal";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { SurveySummary } from "@/types/exam";

type DialogKind = "candidates" | "exams" | "delete" | "restore";

/** Thao tác trên 1 kỳ khảo sát (người thi, thêm đề, xóa, khôi phục) dùng chung cho bảng kỳ, Lưu trữ và trang chi tiết.
 *  `dialogs` phải được render trong trang. */
export function useSurveyActions({
  onDeleted,
  onRestored,
}: {
  onDeleted?: () => void;
  onRestored?: () => void;
} = {}) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<{ kind: DialogKind; survey: SurveySummary; waiting?: number } | null>(null);
  const close = () => setDialog(null);

  function refreshLists() {
    queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
    queryClient.invalidateQueries({ queryKey: EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: EXAM_ARCHIVE_INFO_KEY });
    queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
    queryClient.invalidateQueries({ queryKey: EXAM_RESULTS_KEY });
  }

  const deleteMutation = useMutation({
    mutationFn: (survey: SurveySummary) => deleteSurvey(survey.id),
    onSuccess: (_, survey) => {
      toast.success(`Đã chuyển ${survey.code} vào Lưu trữ`);
      onDeleted?.();
      queryClient.removeQueries({ queryKey: surveyKey(survey.id) });
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được kỳ khảo sát. Vui lòng thử lại."),
    onSettled: () => {
      close();
      refreshLists();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (survey: SurveySummary) => restoreSurvey(survey.id),
    onSuccess: (_, survey) => {
      toast.success(`Đã khôi phục ${survey.code}`);
      queryClient.invalidateQueries({ queryKey: surveyKey(survey.id) });
      onRestored?.();
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không khôi phục được kỳ khảo sát. Vui lòng thử lại."),
    onSettled: () => {
      close();
      refreshLists();
    },
  });

  let dialogs: ReactNode = null;
  if (dialog?.kind === "candidates") dialogs = <SurveyCandidatesModal survey={dialog.survey} onClose={close} />;
  else if (dialog?.kind === "exams") dialogs = <SurveyExamsModal survey={dialog.survey} onClose={close} />;
  else if (dialog?.kind === "delete")
    dialogs = (
      <ConfirmDialog
        tone="danger"
        title={`Xóa kỳ khảo sát ${dialog.survey.code}?`}
        message={
          <>
            <span className="line-clamp-3 font-medium text-slate-700 [overflow-wrap:anywhere]">{dialog.survey.name}</span>
            <span className="mt-1 block">
              {dialog.survey.kind === "practice"
                ? "Kỳ chuyển vào Lưu trữ, không chấm thêm được nữa."
                : `Kỳ cùng ${dialog.survey.exam_count} đề chuyển vào Lưu trữ, người thi không thấy kỳ này nữa. Ai đang làm dở vẫn được làm nốt.`}{" "}
              Kết quả còn nguyên, xem lại ở Kết quả đánh giá, bộ lọc Kỳ trong Lưu trữ.
            </span>
            {!!dialog.waiting && (
              <span className="mt-2 block rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                Còn {dialog.waiting} người chờ chấm tự luận. Xóa rồi thì kỳ này không được nhắc chấm nữa.
              </span>
            )}
          </>
        }
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate(dialog.survey)}
        onCancel={close}
      />
    );
  else if (dialog?.kind === "restore")
    dialogs = (
      <ConfirmDialog
        title={`Khôi phục ${dialog.survey.code}?`}
        message={
          <>
            <span className="line-clamp-3 font-medium text-slate-700 [overflow-wrap:anywhere]">{dialog.survey.name}</span>
            <span className="mt-1 block">
              {dialog.survey.status === "published" && !dialog.survey.is_overdue
                ? "Kỳ đang ở trạng thái Công khai và còn hạn nên người thi sẽ thấy lại ngay."
                : "Kỳ trở về Khảo sát đánh giá nội bộ cùng các đề, giữ nguyên trạng thái lúc xóa."}
            </span>
          </>
        }
        confirmLabel="Khôi phục"
        loading={restoreMutation.isPending}
        onConfirm={() => restoreMutation.mutate(dialog.survey)}
        onCancel={close}
      />
    );

  return {
    dialogs,
    editCandidates: (survey: SurveySummary) => setDialog({ kind: "candidates", survey }),
    addExams: (survey: SurveySummary) => setDialog({ kind: "exams", survey }),
    restore: (survey: SurveySummary) => setDialog({ kind: "restore", survey }),
    /** waiting: số người còn bài tự luận chờ chấm, để cảnh báo trước khi xóa */
    remove: (survey: SurveySummary, waiting?: number) => setDialog({ kind: "delete", survey, waiting }),
  };
}
