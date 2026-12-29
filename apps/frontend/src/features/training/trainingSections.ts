import type { IconName } from "@/components/ui/Icon";

interface TrainingSection {
  title: string;
  /** Tên dưới icon ở màn điện thoại */
  shortTitle: string;
  description: string;
  path: string;
  icon: IconName;
}

/** Các chức năng quản lý của Đào tạo nội bộ, chỉ người được phân quyền thấy (useCanManageTraining).
 *  Thứ tự mảng = thứ tự làm việc (Bước 1 → 3), trang Đào tạo đánh số theo thứ tự này. */
export const TRAINING_SECTIONS: TrainingSection[] = [
  {
    title: "Ngân hàng câu hỏi",
    shortTitle: "Câu hỏi",
    description: "Soạn hoặc nhập câu hỏi từ Excel vào kho dùng chung.",
    path: "/training/questions",
    icon: "question",
  },
  {
    title: "Khảo sát đánh giá nội bộ",
    shortTitle: "Khảo sát",
    description: "Tạo kỳ khảo sát, lấy câu hỏi từ kho làm đề, giao người thi hoặc chấm thực hành.",
    path: "/training/exams",
    icon: "exam",
  },
  {
    title: "Kết quả đánh giá",
    shortTitle: "Kết quả",
    description: "Xem kết quả theo kỳ hoặc theo nhân sự, chấm bài tự luận.",
    path: "/training/results",
    icon: "chart",
  },
];
