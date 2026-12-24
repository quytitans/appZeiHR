import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { normalizeText } from "@/lib/text";

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** brand: thao tác thường (mặc định) · danger: thao tác không hoàn tác được (xóa...) */
  tone?: "brand" | "danger";
  icon?: IconName;
  /** Phải gõ đúng cụm này mới bấm xác nhận được (không phân biệt dấu/hoa thường) - cho thao tác mất dữ liệu */
  confirmPhrase?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE = {
  brand: {
    iconWrap: "bg-brand-50 text-brand-700 ring-8 ring-brand-50/50",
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
  confirmPhrase,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState("");
  const confirmed = !confirmPhrase || normalizeText(typed.trim()) === normalizeText(confirmPhrase);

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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // React truyền sự kiện qua portal theo cây component: không chặn thì form chứa hộp này cũng bị submit
    e.stopPropagation();
    if (confirmed && !loading) onConfirm();
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center">
      <div
        className="absolute inset-0 animate-[fadeIn_120ms_ease-out] bg-slate-900/40 backdrop-blur-[2px]"
        onClick={() => !loading && onCancel()}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative max-h-full w-full max-w-sm overflow-y-auto animate-[popIn_160ms_ease-out] rounded-2xl bg-white p-6 text-center shadow-2xl ring-1 ring-slate-900/5"
      >
        <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${styles.iconWrap}`}>
          <Icon name={icon} className="h-6 w-6" />
        </span>
        <h2 id="confirm-dialog-title" className="mt-5 text-base font-semibold text-slate-900">
          {title}
        </h2>
        <div className="mt-2 text-sm leading-relaxed text-slate-500">{message}</div>
        {confirmPhrase && (
          <label className="mt-4 block text-left text-sm text-slate-600">
            Gõ <strong className="text-red-600">{confirmPhrase}</strong> để xác nhận
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={loading}
              autoFocus
              autoComplete="off"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/30"
            />
          </label>
        )}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={loading} className="w-full">
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            disabled={loading || !confirmed}
            className={`w-full ${styles.button}`}
            autoFocus={!confirmPhrase}
          >
            {loading ? "Đang xử lý..." : confirmLabel}
          </Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
