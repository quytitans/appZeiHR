import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

/** Hiện trước khi xem lại bài của đề còn thi lại được: xem đáp án rồi thì mất quyền thi lại */
export function ReviewWarningDialog({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmDialog
      icon="alert"
      title="Xem lại bài thì không thi lại được nữa"
      message="Bài xem lại có đáp án đúng. Đề này bạn còn được thi lại; xem rồi thì kết quả hiện tại là kết quả cuối cùng."
      confirmLabel="Vẫn xem"
      cancelLabel="Để sau"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
