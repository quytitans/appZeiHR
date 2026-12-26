import { useMutation, useQueryClient } from "@tanstack/react-query";

import { MY_EXAMS_KEY, myExamKey, startMyExam } from "@/api/exams";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";

/** Bắt đầu làm bài hoặc thi lại: trang bài thi tự chuyển sang màn làm bài khi máy chủ trả về */
export function useStartExam(examId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => startMyExam(examId),
    onSuccess: (detail) => {
      queryClient.setQueryData(myExamKey(examId), detail);
      queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: myExamKey(examId) }); // vd vừa quá hạn
      toast.error(getErrorDetail(err) ?? "Không bắt đầu được bài thi. Kiểm tra mạng rồi thử lại.");
    },
  });
}
