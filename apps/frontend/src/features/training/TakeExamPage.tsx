import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Link, useParams } from "react-router-dom";

import { getMyExam, myExamKey } from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { formatViDate } from "@/components/ui/DateInput";
import { ExamResultView } from "@/features/training/components/ExamResultView";
import { ExamRunner } from "@/features/training/components/ExamRunner";
import { useStartExam } from "@/features/training/useStartExam";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";
import type { MyExamDetail } from "@/types/exam";

/** 1 đề của người thi: giới thiệu -> làm bài (toàn màn hình) -> kết quả. Máy chủ quyết định đang ở bước nào. */
export function TakeExamPage() {
  const examId = Number(useParams().examId);
  const token = useAuthStore((state) => state.token);
  const {
    data: loaded,
    dataUpdatedAt,
    error,
    isLoading,
  } = useQuery({
    queryKey: myExamKey(examId),
    queryFn: () => getMyExam(examId),
    enabled: !!token && Number.isInteger(examId),
    // Không dùng lại bản cũ: mở lại bài đang làm phải có đúng câu trả lời và giờ còn lại mới nhất
    gcTime: 0,
  });

  // Đề bị xóa khi đang làm: lần tải lại báo 404 nhưng React Query vẫn giữ bản cũ -> không dùng bản đó nữa
  const gone = axios.isAxiosError(error) && error.response?.status === 404;
  const data = gone ? undefined : loaded;

  // Hết phiên đăng nhập giữa bài: đăng nhập xong quay lại đúng trang này, câu trả lời đã lưu vẫn còn
  if (!token) return <DocumentsLoginRequired icon="exam" message="Bạn cần đăng nhập để làm bài thi." />;
  // Đang thi lại thì đã có kết quả lần trước: phải xét đang làm bài trước
  if (data?.in_progress) {
    return (
      <ExamRunner
        key={`${data.id}-${data.attempt_no}`}
        exam={data}
        deadline={dataUpdatedAt + (data.remaining_seconds ?? 0) * 1000}
      />
    );
  }
  if (data?.result) return <ExamResultView exam={data} result={data.result} />;

  return (
    <PageShell>
      <div className="mx-auto max-w-lg px-4 py-4 sm:py-8">
        <Link
          to="/training"
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          Đào tạo nội bộ
        </Link>
        {isLoading && <p className="py-16 text-center text-sm text-slate-500">Đang tải...</p>}
        {!isLoading && !data && (
          <p className="py-16 text-center text-sm text-red-600">
            {getErrorDetail(error) ?? "Không tải được đề thi. Vui lòng tải lại trang."}
          </p>
        )}
        {data && <ExamIntro exam={data} />}
      </div>
    </PageShell>
  );
}

function ExamIntro({ exam }: { exam: MyExamDetail }) {
  const start = useStartExam(exam.id);

  const facts = [
    { label: "Số câu", value: String(exam.question_count) },
    { label: "Thời gian", value: `${exam.duration_minutes} phút` },
    { label: "Đạt từ", value: `${exam.pass_percent}%` },
  ];
  return (
    <section className="mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-brand-700 px-5 py-6 text-white">
        {exam.category && <p className="text-sm text-brand-100 [overflow-wrap:anywhere]">{exam.category.name}</p>}
        <h1 className="mt-1 text-xl font-bold [overflow-wrap:anywhere]">{exam.name}</h1>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 text-center">
        {facts.map((fact) => (
          <div key={fact.label} className="flex flex-col-reverse px-2 py-4">
            <dt className="text-xs text-slate-500">{fact.label}</dt>
            <dd className="text-lg font-bold tabular-nums text-brand-700">{fact.value}</dd>
          </div>
        ))}
      </dl>
      <div className="p-5">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
          {exam.due_date && <li>Bắt đầu chậm nhất trong ngày {formatViDate(exam.due_date)}.</li>}
          {exam.exam_count > 1 && <li>Kỳ có {exam.exam_count} đề, bấm bắt đầu sẽ nhận ngẫu nhiên 1 đề.</li>}
          <li>
            {exam.allow_retake
              ? exam.exam_count > 1
                ? "Được thi lại tới khi hết hạn, mỗi lần thi lại ưu tiên đề chưa làm; lấy kết quả cao nhất."
                : "Được thi lại tới khi hết hạn, lấy kết quả cao nhất."
              : "Mỗi người chỉ được thi 1 lần."}
          </li>
          <li>Bấm bắt đầu là tính giờ. Thoát ra giữa chừng, đồng hồ vẫn chạy.</li>
          <li>Câu trả lời tự lưu, mở lại là làm tiếp được khi còn giờ.</li>
          <li>Hết giờ, bài tự nộp với các câu đã trả lời.</li>
          {exam.essay_count > 0 && (
            <li>
              Đề có câu tự luận, bạn tự gõ câu trả lời. Người quản lý chấm phần này nên kết quả có sau khi chấm xong.
            </li>
          )}
          <li>Câu có nhiều đáp án phải chọn đủ và đúng hết mới tính điểm.</li>
          <li>Số lần rời màn hình làm bài được ghi lại để người quản lý tham khảo.</li>
        </ul>
        {exam.is_overdue || exam.is_closed ? (
          <p
            className={`mt-5 flex min-h-[3rem] items-center justify-center gap-2 rounded-lg text-base font-medium ${
              exam.is_overdue ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
            }`}
          >
            <Icon name="lock" className="h-5 w-5" />
            {exam.is_overdue ? "Kỳ thi đã quá hạn" : "Kỳ thi đang khóa, chưa làm bài được"}
          </p>
        ) : (
          <Button onClick={() => start.mutate()} disabled={start.isPending} className="mt-5 min-h-[3rem] w-full !text-base">
            {start.isPending ? "Đang mở đề..." : "Bắt đầu làm bài"}
          </Button>
        )}
      </div>
    </section>
  );
}
