import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { downloadDocument, setDocumentFavorite } from "@/api/documents";
import { HighlightText } from "@/components/ui/HighlightText";
import { Icon } from "@/components/ui/Icon";
import { FileTypeIcon } from "@/features/documents/components/FileTypeIcon";
import { canPreview, formatFileSize } from "@/features/documents/fileTypes";
import { copyText } from "@/lib/clipboard";
import { reportError } from "@/lib/errorReporter";

export const fileIconButton =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-brand-50 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400 sm:h-7 sm:w-7";

/** Link chia sẻ nội bộ - người nhận vẫn phải đăng nhập và có quyền xem nhóm mới mở được */
export function documentShareUrl(documentId: number): string {
  return `${window.location.origin}/documents/view/${documentId}`;
}

/** Nút tải về dạng icon (tải qua API có kiểm tra quyền) */
export function DownloadButton({
  documentId,
  fileName,
  download,
}: {
  documentId: number;
  fileName: string;
  /** Cách tải khác Tài liệu văn bản ban hành (vd file đính kèm hồ sơ nhân sự) */
  download?: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function handleClick() {
    setState("loading");
    try {
      if (download) {
        await download();
        setState("idle");
        return;
      }
      await downloadDocument(documentId, fileName);
      setState("idle");
      // Tải về cũng tính là đã xem
      queryClient.invalidateQueries({ queryKey: ["document-shortcuts"] });
    } catch (err) {
      reportError(err);
      setState("error");
    }
  }

  const label = state === "error" ? "Không tải được file, bấm để thử lại" : `Tải về ${fileName}`;
  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={state === "loading"}
      title={state === "error" ? label : "Tải về"}
      aria-label={label}
      className={`${fileIconButton} ${state === "error" ? "!text-red-600" : ""}`}
    >
      <Icon
        name={state === "loading" ? "spinner" : "download"}
        className={`h-4 w-4 ${state === "loading" ? "animate-spin" : ""}`}
      />
    </button>
  );
}

/** Nút sao chép link chia sẻ nội bộ; đổi thành dấu tích 2 giây sau khi chép */
export function CopyLinkButton({ documentId, className = "" }: { documentId: number; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function handleClick() {
    setState((await copyText(documentShareUrl(documentId))) ? "copied" : "error");
  }

  const label =
    state === "copied" ? "Đã sao chép link" : state === "error" ? "Không sao chép được link" : "Sao chép link";
  return (
    <button
      type="button"
      onClick={handleClick}
      title={label}
      aria-label={label}
      className={`${fileIconButton} ${state === "copied" ? "!bg-brand-50 !text-brand-700" : ""} ${
        state === "error" ? "!text-red-600" : ""
      } ${className}`}
    >
      <Icon name={state === "copied" ? "check" : "link"} className="h-4 w-4" />
      <span aria-live="polite" className="sr-only">
        {state !== "idle" ? label : ""}
      </span>
    </button>
  );
}

/** Ngôi sao ghim tài liệu; đổi ngay trên giao diện, lỗi thì trả về như cũ */
export function FavoriteButton({
  documentId,
  active,
  size = "sm",
}: {
  documentId: number;
  active: boolean;
  size?: "sm" | "md";
}) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(active);
  const [saving, setSaving] = useState(false);
  useEffect(() => setCurrent(active), [active]);

  async function handleClick() {
    const next = !current;
    setCurrent(next);
    setSaving(true);
    try {
      await setDocumentFavorite(documentId, next);
      for (const key of ["documents", "document-shortcuts", "document"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (err) {
      reportError(err);
      setCurrent(!next);
    } finally {
      setSaving(false);
    }
  }

  const label = current ? "Bỏ ghim" : "Ghim tài liệu";
  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={saving}
      aria-pressed={current}
      title={label}
      aria-label={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-md transition-colors hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        size === "md" ? "h-10 w-10 sm:h-9 sm:w-9" : "h-6 w-6"
      } ${current ? "text-brand-500" : "text-slate-300 hover:text-brand-500"}`}
    >
      <Icon name="star" className={`${size === "md" ? "h-5 w-5" : "h-4 w-4"} ${current ? "fill-current" : ""}`} />
    </button>
  );
}

/**
 * Ô File trong bảng: icon loại file, tên (bấm để xem trước), dung lượng, nút xem trước + tải về.
 */
export function FileCell({
  documentId,
  fileName,
  fileSize,
  search,
  onPreview,
  lockedReason,
}: {
  documentId: number;
  fileName: string;
  fileSize: number | null;
  /** Từ khóa đang tìm - tô đậm trong tên file */
  search?: string;
  onPreview: () => void;
  /** Có giá trị = tài liệu đang khóa với người xem: chỉ hiện tên, không xem trước / tải được */
  lockedReason?: string | null;
}) {
  const previewable = canPreview(fileName);
  const size = formatFileSize(fileSize);
  if (lockedReason !== undefined && lockedReason !== null) {
    return (
      <div className="flex min-w-0 items-center gap-2" title={`Tài liệu đang tạm khóa${lockedReason ? `: ${lockedReason}` : ""}`}>
        <FileTypeIcon fileName={fileName} />
        <div className="min-w-0 flex-1">
          <span className="block truncate font-medium text-slate-400">
            <HighlightText text={fileName} query={search} />
          </span>
          {size && <span className="block text-[11px] text-slate-400">{size}</span>}
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          <Icon name="lock" className="h-3 w-3" />
          Tạm khóa
        </span>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-2">
      <FileTypeIcon fileName={fileName} />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onPreview}
          disabled={!previewable}
          title={previewable ? `Xem trước ${fileName}` : fileName}
          className="block max-w-full truncate rounded text-left font-medium text-brand-700 hover:text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-default disabled:text-slate-700 disabled:no-underline"
        >
          <HighlightText text={fileName} query={search} />
        </button>
        {size && <span className="block text-[11px] text-slate-400">{size}</span>}
      </div>
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={onPreview}
          disabled={!previewable}
          title={previewable ? "Xem trước" : "Loại file này chưa xem trước được"}
          aria-label={`Xem trước ${fileName}`}
          className={fileIconButton}
        >
          <Icon name="eye" className="h-4 w-4" />
        </button>
        <DownloadButton documentId={documentId} fileName={fileName} />
      </div>
    </div>
  );
}
