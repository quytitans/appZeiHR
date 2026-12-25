import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/ui/Icon";
import { DocumentViewer } from "@/features/documents/components/DocumentViewer";
import { CopyLinkButton, DownloadButton, fileIconButton } from "@/features/documents/components/FileActions";
import { FileTypeIcon } from "@/features/documents/components/FileTypeIcon";
import { formatFileSize } from "@/features/documents/fileTypes";
import { useFullscreen } from "@/hooks/useFullscreen";

export interface PreviewTarget {
  id: number;
  title: string;
  fileName: string;
  fileSize: number | null;
  /** Tài liệu trong Lưu trữ không có link chia sẻ */
  shareable: boolean;
}

/** Cửa sổ xem trước gần toàn màn hình; Esc hoặc bấm nền tối để đóng. */
export function DocumentPreviewModal({ target, onClose }: { target: PreviewTarget; onClose: () => void }) {
  // Giữ onClose mới nhất mà không gắn lại sự kiện mỗi lần trang cha render lại
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, []);

  const size = formatFileSize(target.fileSize);
  const panelRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(panelRef);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-6">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Xem trước ${target.title}`}
        className={`relative flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl ${
          fullscreen.isFullscreen ? "fixed inset-0 z-[60]" : "max-w-6xl sm:rounded-2xl"
        }`}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 py-2 pl-4 pr-1 sm:gap-3 sm:px-4 sm:py-3">
          <FileTypeIcon fileName={target.fileName} size="md" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-slate-900" title={target.title}>
              {target.title}
            </h2>
            <p className="truncate text-xs text-slate-500" title={target.fileName}>
              {target.fileName}
              {size && ` · ${size}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center sm:gap-1">
            {target.shareable && <CopyLinkButton documentId={target.id} />}
            <DownloadButton documentId={target.id} fileName={target.fileName} />
            <button
              type="button"
              onClick={fullscreen.toggle}
              title={fullscreen.isFullscreen ? "Thoát toàn màn hình (Esc)" : "Xem toàn màn hình"}
              aria-label={fullscreen.isFullscreen ? "Thoát toàn màn hình" : "Xem toàn màn hình"}
              className={fileIconButton}
            >
              <Icon name={fullscreen.isFullscreen ? "minimize" : "maximize"} className="h-4 w-4" />
            </button>
            <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <button type="button" onClick={onClose} title="Đóng (Esc)" aria-label="Đóng" className={fileIconButton}>
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <DocumentViewer documentId={target.id} fileName={target.fileName} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
