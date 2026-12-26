import type { IconName } from "@/components/ui/Icon";

interface TrainingSection {
  title: string;
  /** Tên dưới icon ở màn điện thoại */
  shortTitle: string;
  description: string;
  path: string;
  icon: IconName;
}

/** Các chức năng quản lý của Đào tạo nội bộ, chỉ người được phân quyền thấy (useCanManageTraining) */
export const TRAINING_SECTIONS: TrainingSection[] = [
  {
    title: "Ngân hàng câu hỏi",
    shortTitle: "Câu hỏi",
    description: "Kho câu hỏi dùng chung để tạo đề thi.",
    path: "/training/questions",
    icon: "question",
  },
  {
    title: "Ngân hàng đề thi",
    shortTitle: "Đề thi",
    description: "Các đề thi dùng để đánh giá nhân viên.",
    path: "/training/exams",
    icon: "exam",
  },
  {
    title: "Kết quả đánh giá",
    shortTitle: "Kết quả",
    description: "Ai đã làm bài, đạt hay không đạt.",
    path: "/training/results",
    icon: "chart",
  },
];
