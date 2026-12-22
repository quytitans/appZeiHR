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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-[90vh] w-full ${SIZE_CLASSES[size]} flex-col rounded-2xl bg-white shadow-xl`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
