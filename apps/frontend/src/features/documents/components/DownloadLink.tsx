import { useState } from "react";

import { downloadDocument } from "@/api/documents";
import { Icon } from "@/components/ui/Icon";

/** Tải file qua API có kiểm tra quyền (không có link công khai tới file). */
export function DownloadLink({
  documentId,
  fileName,
  textClass = "text-sm",
}: {
  documentId: number;
  fileName: string;
  /** Cỡ chữ - bảng tài liệu dùng cỡ nhỏ hơn để hiển thị được nhiều dòng */
  textClass?: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function handleClick() {
    setState("loading");
    try {
      await downloadDocument(documentId, fileName);
      setState("idle");
    } catch {
      setState("error");
    }
  }

  return (
    <span className="block max-w-full">
      <button
        type="button"
        onClick={handleClick}
        disabled={state === "loading"}
        title={fileName}
        className={`inline-flex max-w-full items-center gap-1.5 rounded ${textClass} font-medium text-brand-700 hover:text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-60`}
      >
        <Icon
          name={state === "loading" ? "spinner" : "download"}
          className={`h-4 w-4 shrink-0 ${state === "loading" ? "animate-spin" : ""}`}
        />
        <span className="truncate">{fileName}</span>
      </button>
      {state === "error" && (
        <span role="alert" className="block text-xs text-red-600">
          Không tải được file, thử lại sau.
        </span>
      )}
    </span>
  );
}
