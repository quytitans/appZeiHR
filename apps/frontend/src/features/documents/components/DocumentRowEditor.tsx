import { useRef, useState } from "react";

import type { UploadConfig } from "@/api/documents";
import { Icon } from "@/components/ui/Icon";
import { getFileProblem } from "@/features/documents/upload";
import type { IssuedDocument } from "@/types/documents";

/** Trạng thái đang sửa của 1 dòng tài liệu. Gỡ file chỉ là tạm thời cho tới khi bấm Lưu. */
export interface DocumentDraft {
  id: number;
  title: string;
  description: string;
  categoryId: number;
  /** Đã bấm gỡ file cũ (chưa xóa thật) */
  fileRemoved: boolean;
  /** File thay thế - lưu xong thì file cũ bị xóa vĩnh viễn */
  newFile: File | null;
}

export function draftFromDocument(doc: IssuedDocument): DocumentDraft {
  return {
    id: doc.id,
    title: doc.title,
    description: doc.description ?? "",
    categoryId: doc.category.id,
    fileRemoved: false,
    newFile: null,
  };
}

/** Lý do chưa lưu được, null nếu hợp lệ */
export function getDraftProblem(draft: DocumentDraft): string | null {
  if (!draft.title.trim()) return "Tên tài liệu không được để trống.";
  if (!draft.description.trim()) return "Mô tả không được để trống.";
  if (draft.fileRemoved && !draft.newFile) return "Đã gỡ file: chọn file thay thế hoặc bấm Hoàn tác.";
  return null;
}

export const editInputClass =
  "w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-[13px] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

const smallButton =
  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50";

/** Ô File khi đang sửa: gỡ file (tạm thời) -> chọn file thay thế, hoặc hoàn tác. */
export function FileEditCell({
  fileName,
  draft,
  config,
  onChange,
}: {
  fileName: string;
  draft: DocumentDraft;
  config: UploadConfig | undefined;
  onChange: (patch: Partial<DocumentDraft>) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const canReplace = !!config?.is_ready;

  function handlePick(file: File | undefined) {
    if (!file || !config) return;
    const reason = getFileProblem(file, config);
    setProblem(reason ? `"${file.name}" ${reason}.` : null);
    if (!reason) onChange({ newFile: file });
  }

  const picker = (
    <input
      ref={inputRef}
      type="file"
      className="hidden"
      accept={config?.extensions.map((ext) => `.${ext}`).join(",")}
      onChange={(e) => {
        handlePick(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  if (draft.newFile) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50/60 px-2 py-1">
          <Icon name="upload" className="h-3.5 w-3.5 shrink-0 text-brand-700" />
          <span className="min-w-0 flex-1 truncate font-medium text-brand-800" title={draft.newFile.name}>
            {draft.newFile.name}
          </span>
          <button
            type="button"
            title="Bỏ file mới"
            aria-label="Bỏ file mới chọn"
            onClick={() => onChange({ newFile: null })}
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-600"
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="text-[11px] leading-snug text-amber-700">
          Thay cho <span className="font-medium">{fileName}</span>. File cũ bị xóa vĩnh viễn khi Lưu.
        </p>
      </div>
    );
  }

  if (draft.fileRemoved) {
    return (
      <div className="space-y-1 rounded-md border border-dashed border-amber-300 bg-amber-50/60 px-2 py-1.5">
        {picker}
        <p className="truncate text-[11px] text-amber-800" title={fileName}>
          Đã gỡ <span className="line-through">{fileName}</span>
        </p>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={`${smallButton} bg-brand-700 text-white hover:bg-brand-800`}
          >
            <Icon name="upload" className="h-3.5 w-3.5" />
            Chọn file
          </button>
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              onChange({ fileRemoved: false });
            }}
            className={`${smallButton} text-slate-600 hover:bg-white`}
          >
            <Icon name="refresh" className="h-3.5 w-3.5" />
            Hoàn tác
          </button>
        </div>
        {problem && <p className="text-[11px] text-red-600">{problem}</p>}
        {config && (
          <p className="text-[11px] text-slate-400">
            {config.extensions.join(", ")} · tối đa {config.max_size_mb}MB
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Icon name="file-pdf" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      <span className="min-w-0 flex-1 truncate text-slate-700" title={fileName}>
        {fileName}
      </span>
      <button
        type="button"
        onClick={() => onChange({ fileRemoved: true })}
        disabled={!canReplace}
        title={canReplace ? "Gỡ file để thay file khác" : "Chưa cấu hình Google Drive nên chưa thay file được"}
        aria-label="Gỡ file"
        className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
      >
        <Icon name="trash" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
