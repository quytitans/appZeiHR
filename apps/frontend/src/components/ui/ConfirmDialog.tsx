import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** brand: thao tác thường (mặc định) · danger: thao tác không hoàn tác được (xóa...) */
  tone?: "brand" | "danger";
  icon?: IconName;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE = {
  brand: {
    iconWrap: "bg-brand-50 text-brand-600 ring-8 ring-brand-50/50",
    button: "",
  },
  danger: {
    iconWrap: "bg-red-50 text-red-600 ring-8 ring-red-50/50",
    button: "!bg-red-600 hover:!bg-red-700 focus-visible:!ring-red-500",
  },
};

/**
 * Hộp xác nhận dùng chung - thay cho window.confirm() của trình duyệt. Có thể mở chồng lên
 * Modal khác: Esc chỉ đóng hộp này (chặn sự kiện ở pha capture để Modal bên dưới không nhận).
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  tone = "brand",
  icon = tone === "danger" ? "trash" : "refresh",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (!loading) onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel, loading]);

  const styles = TONE[tone];

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center">
      <div
        className="absolute inset-0 animate-[fadeIn_120ms_ease-out] bg-slate-900/40 backdrop-blur-[2px]"
        onClick={() => !loading && onCancel()}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative w-full max-w-sm animate-[popIn_160ms_ease-out] rounded-2xl bg-white p-6 text-center shadow-2xl ring-1 ring-slate-900/5"
      >
        <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${styles.iconWrap}`}>
          <Icon name={icon} className="h-6 w-6" />
        </span>
        <h2 id="confirm-dialog-title" className="mt-5 text-base font-semibold text-slate-900">
          {title}
        </h2>
        <div className="mt-2 text-sm leading-relaxed text-slate-500">{message}</div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onCancel} disabled={loading} className="w-full">
            {cancelLabel}
          </Button>
          <Button onClick={onConfirm} disabled={loading} className={`w-full ${styles.button}`} autoFocus>
            {loading ? "Đang xử lý..." : confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
