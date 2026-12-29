import { useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { fileIconButton } from "@/features/documents/components/FileActions";
import { FileTypeIcon } from "@/features/documents/components/FileTypeIcon";
import { formatFileSize } from "@/features/documents/fileTypes";
import { EmployeeDocumentDownload } from "@/features/personnel/components/EmployeeDocumentFile";
import { formatDate } from "@/lib/format";
import { DOCUMENT_TYPE_LABELS, type EmployeeDocument } from "@/types/personnel";

interface DocumentListProps {
  documents: EmployeeDocument[];
  onSelect: (document: EmployeeDocument) => void;
  /** Có truyền thì hiện nút xóa (kèm bước xác nhận ngay trên dòng) */
  onDelete?: (document: EmployeeDocument) => void;
  deletingId?: number | null;
  /** Có truyền thì hiện nút xem trước + tải về trên mỗi dòng */
  employeeId?: number;
}

export function DocumentList({ documents, onSelect, onDelete, deletingId, employeeId }: DocumentListProps) {
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  if (documents.length === 0) {
    return <p className="text-sm text-slate-400">Chưa có tài liệu đính kèm.</p>;
  }

  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {documents.map((doc) => (
        <li key={doc.id} className="flex flex-wrap items-center justify-end gap-x-3 px-3 py-2.5">
          <button
            type="button"
            onClick={() => onSelect(doc)}
            className="flex min-w-0 flex-1 items-center gap-3 text-left max-sm:basis-full"
          >
            <FileTypeIcon fileName={doc.file_name} />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-800 max-sm:[overflow-wrap:anywhere] sm:truncate hover:text-brand-700 hover:underline">
                {doc.file_name}
              </span>
              <span className="block text-xs text-slate-500">
                {DOCUMENT_TYPE_LABELS[doc.doc_type] ?? doc.doc_type} · {formatDate(doc.uploaded_at)}
                {doc.file_size ? ` · ${formatFileSize(doc.file_size)}` : ""}
              </span>
            </span>
          </button>

          {employeeId !== undefined && (
            <span className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => onSelect(doc)}
                title="Xem trước"
                aria-label={`Xem trước ${doc.file_name}`}
                className={fileIconButton}
              >
                <Icon name="eye" className="h-4 w-4" />
              </button>
              <EmployeeDocumentDownload employeeId={employeeId} document={doc} />
            </span>
          )}

          {onDelete &&
            (confirmingId === doc.id ? (
              <span className="flex shrink-0 items-center gap-2 text-xs">
                <span className="text-slate-500">Xóa?</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingId(null);
                    onDelete(doc);
                  }}
                  className="font-medium text-red-600 hover:underline"
                >
                  Xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingId(null)}
                  className="text-slate-500 hover:underline"
                >
                  Hủy
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingId(doc.id)}
                disabled={deletingId === doc.id}
                className="shrink-0 rounded-md p-3 text-slate-400 sm:p-1.5 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                aria-label={`Xóa ${doc.file_name}`}
              >
                <Icon name={deletingId === doc.id ? "spinner" : "trash"} className="h-4 w-4" />
              </button>
            ))}
        </li>
      ))}
    </ul>
  );
}
