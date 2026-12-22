import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, type ReactNode } from "react";

import { fetchDocumentPreview } from "@/api/documents";
import { Icon } from "@/components/ui/Icon";
import { DownloadButton } from "@/features/documents/components/FileActions";
import { PdfViewer } from "@/features/documents/components/PdfViewer";
import { getFileKind, KIND_NAMES, needsConversion } from "@/features/documents/fileTypes";

/**
 * Hiển thị file ngay trong trang: PDF qua pdf.js (xem được cả trên điện thoại), ảnh qua <img>, Word/Excel/
 * PowerPoint qua bản PDF backend chuyển đổi. File lấy bằng API có kiểm tra quyền rồi hiển thị qua
 * object URL - không có link công khai.
 */
export function DocumentViewer({
  documentId,
  fileName,
  fetchPreview,
  previewKey,
  downloadButton,
}: {
  documentId: number;
  fileName: string;
  /** Nguồn file khác Tài liệu văn bản ban hành (vd file đính kèm hồ sơ nhân sự) - kèm previewKey, downloadButton */
  fetchPreview?: () => Promise<Blob>;
  previewKey?: readonly unknown[];
  downloadButton?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const kind = getFileKind(fileName);
  const isIssuedDocument = !fetchPreview;
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: previewKey ?? ["document-preview", documentId],
    queryFn: fetchPreview ?? (() => fetchDocumentPreview(documentId)),
    retry: false,
    staleTime: 5 * 60_000,
    gcTime: 60_000,
  });

  const url = useMemo(() => (data ? URL.createObjectURL(data) : null), [data]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  // Mở xem cũng tính là đã xem -> cập nhật mục Xem gần đây
  useEffect(() => {
    if (data && isIssuedDocument) queryClient.invalidateQueries({ queryKey: ["document-shortcuts"] });
  }, [data, isIssuedDocument, queryClient]);

  if (isLoading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="relative h-12 w-12">
          <span className="absolute inset-0 rounded-full border-4 border-brand-100" />
          <span className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-brand-700" />
        </span>
        <p className="text-sm font-medium text-slate-700">Đang chuẩn bị bản xem trước...</p>
        {needsConversion(kind) && (
          <p className="max-w-sm text-xs text-slate-400">
            File {KIND_NAMES[kind]} được chuyển sang PDF để xem, lần đầu mở có thể mất vài giây.
          </p>
        )}
      </div>
    );
  }

  if (isError || !url) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <Icon name="close" className="h-6 w-6" />
        </span>
        <p className="max-w-sm text-sm text-slate-700">
          {error instanceof Error ? error.message : "Không tải được bản xem trước."}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
          >
            <Icon name="refresh" className="h-4 w-4" />
            Thử lại
          </button>
          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white pl-3 pr-1 text-sm text-slate-600">
            Tải về
            {downloadButton ?? <DownloadButton documentId={documentId} fileName={fileName} />}
          </span>
        </div>
      </div>
    );
  }

  if (data?.type.startsWith("image/")) {
    return (
      <div className="flex h-full items-center justify-center overflow-auto bg-slate-100 p-4">
        <img src={url} alt={fileName} className="max-h-full max-w-full rounded-md bg-white object-contain shadow" />
      </div>
    );
  }

  if (data?.type === "application/pdf" || data?.type === "application/octet-stream") {
    return <PdfViewer blob={data} fileName={fileName} />;
  }

  return <iframe src={url} title={`Xem trước ${fileName}`} className="h-full w-full border-0 bg-slate-100" />;
}
