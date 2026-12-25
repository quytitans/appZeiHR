import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/ui/Icon";

/**
 * Xem 1 ảnh toàn màn hình, mở chồng được lên Modal. Chạm ảnh để đổi giữa vừa khung và đúng cỡ (cuộn được);
 * Esc hoặc chạm nền tối để đóng.
 */
export function ImageLightbox({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Bắt Esc ở pha capture để Modal bên dưới không đóng theo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[60] flex flex-col bg-slate-900/95">
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <p className="min-w-0 truncate text-sm text-white/80">{title}</p>
        <button
          type="button"
          onClick={onClose}
          autoFocus
          aria-label="Đóng ảnh"
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Icon name="close" className="h-6 w-6" />
        </button>
      </div>
      <div
        className="flex min-h-0 flex-1 overflow-auto overscroll-contain p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <img
          src={url}
          alt={title}
          onClick={() => setZoomed((v) => !v)}
          className={`m-auto ${zoomed ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}`}
        />
      </div>
    </div>,
    document.body,
  );
}
