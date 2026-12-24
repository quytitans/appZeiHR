import { useRef } from "react";

import { Icon } from "@/components/ui/Icon";

// Cùng loại file với Tài liệu văn bản ban hành (MIME_TYPES ở backend app/modules/documents/files.py)
const ACCEPTED_EXTENSIONS = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png";
export const ACCEPTED_FILES_HINT = "PDF, Word, Excel, PowerPoint, ảnh - tối đa 25MB mỗi file";

/** Nút chọn 1 hoặc nhiều file đính kèm hồ sơ nhân sự */
export function FilePickButton({
  label,
  onPick,
  disabled = false,
  loading = false,
}: {
  /** Tên loại tài liệu, dùng cho aria-label */
  label: string;
  onPick: (files: File[]) => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled || loading}
        onClick={() => inputRef.current?.click()}
        aria-label={`Tải file lên: ${label}`}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-brand-700 hover:border-brand-500 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Icon name={loading ? "spinner" : "upload"} className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        {loading ? "Đang tải lên..." : "Tải file lên"}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ""; // chọn lại đúng file đó vẫn nhận
          if (files.length) onPick(files);
        }}
      />
    </>
  );
}
