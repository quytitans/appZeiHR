import { UsageGuide, type Guide } from "@/components/ui/UsageGuide";

const LEARNER: Guide = {
  tab: "Người tham gia",
  steps: [
    { icon: "exam", title: "Nhận bài", text: "Bài được giao nằm ở mục Bài cần làm, kèm số câu, số phút và hạn làm." },
    { icon: "edit", title: "Làm bài", text: "Chọn đáp án hoặc gõ câu trả lời tự luận. Bài tự lưu trong lúc làm." },
    { icon: "check", title: "Nộp bài", text: "Trả lời hết các câu thì nút Nộp bài hiện ra. Hết giờ máy tự nộp." },
    { icon: "chart", title: "Xem kết quả", text: "Có ngay sau khi nộp. Bài có câu tự luận thì chờ người phụ trách chấm." },
  ],
  notes: [
    "Đồng hồ vẫn chạy khi bạn thoát ra. Vào lại là làm tiếp được.",
    "Bấm Dừng thi thì bài được tính 0 điểm.",
    "Kỳ cho thi lại sẽ lấy lần có điểm cao nhất. Đã xem lại bài kèm đáp án thì không thi lại được nữa.",
  ],
};

const MANAGER: Guide = {
  tab: "Người quản lý",
  steps: [
    { icon: "question", title: "Soạn câu hỏi", text: "Thêm từng câu hoặc nhập từ Excel vào Ngân hàng câu hỏi." },
    { icon: "exam", title: "Tạo kỳ khảo sát", text: "Chọn số câu, tỉ lệ tự luận, người thi và hạn làm bài." },
    { icon: "users", title: "Đặt điểm, công khai", text: "Đặt điểm cho mọi câu rồi chuyển kỳ sang Công khai để giao bài. Cần dừng thi thì bấm ổ khóa trên dòng của kỳ." },
    { icon: "chart", title: "Chấm, xem kết quả", text: "Chấm câu tự luận Đạt / Không đạt, lọc và xuất Excel." },
  ],
  notes: [
    "Đề đã có người làm thì khóa câu hỏi và điểm. Muốn đổi thì nhân bản đề.",
    "Kỳ thực hành chấm trực tiếp theo checklist, không cần giao bài.",
    "Bạn chỉ thấy kỳ do mình tạo. Quản trị hệ thống và CEO thấy tất cả.",
  ],
};

const MANAGER_GUIDES = [MANAGER, LEARNER];
const LEARNER_GUIDES = [LEARNER];

/** Hướng dẫn sử dụng trang Đào tạo nội bộ. Nội dung phải khớp quy tắc thi thật (CLAUDE.md mục Đào tạo nội bộ), đổi quy
 *  tắc thì sửa ở đây. */
export function TrainingGuide({ canManage }: { canManage: boolean }) {
  return <UsageGuide guides={canManage ? MANAGER_GUIDES : LEARNER_GUIDES} storageKey="hkmedi-training-guide-hidden" />;
}
