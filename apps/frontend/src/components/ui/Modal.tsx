import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/ui/Icon";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "md" | "lg" | "xl";
}

const SIZE_CLASSES: Record<NonNullable<ModalProps["size"]>, string> = {
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

/** Các Modal đang mở, mở sau đứng cuối - khi mở chồng (vd form sửa trong popup quản lý) chỉ cái
 *  trên cùng nhận Esc, và chỉ mở khóa cuộn trang khi đã đóng hết. */
const openModals: symbol[] = [];

export function Modal({ title, onClose, children, footer, size = "md" }: ModalProps) {
  const modalIdRef = useRef(Symbol("modal"));

  useEffect(() => {
    const id = modalIdRef.current;
    openModals.push(id);
    document.body.style.overflow = "hidden";
    return () => {
      openModals.splice(openModals.indexOf(id), 1);
      if (openModals.length === 0) document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Modal con đóng trong cùng sự kiện vẫn còn trong danh sách tới lần render sau -> cha không bị đóng theo
      if (e.key === "Escape" && openModals[openModals.length - 1] === modalIdRef.current) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // Điện thoại: bảng trượt lên từ đáy, vừa tầm ngón cái; từ sm trở lên: hộp giữa màn hình
        className={`relative flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-white shadow-xl max-sm:animate-[sheetUp_200ms_ease-out] sm:rounded-2xl ${SIZE_CLASSES[size]}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-4">
          <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="-mr-1 shrink-0 rounded-lg p-2.5 text-slate-400 hover:bg-slate-100 sm:p-1.5 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div
          className={`flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 ${
            footer ? "" : "max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]"
          }`}
        >
          {children}
        </div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-slate-200 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 max-sm:[&>button]:flex-1 sm:px-5 sm:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
