import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { Link, useParams } from "react-router-dom";

import { getDocument } from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { Icon } from "@/components/ui/Icon";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { DocumentViewer } from "@/features/documents/components/DocumentViewer";
import { CopyLinkButton, DownloadButton, FavoriteButton, fileIconButton } from "@/features/documents/components/FileActions";
import { FileTypeIcon } from "@/features/documents/components/FileTypeIcon";
import { formatFileSize } from "@/features/documents/fileTypes";
import { formatDateTime } from "@/features/documents/format";
import { useFullscreen } from "@/hooks/useFullscreen";
import { useAuthStore } from "@/store/authStore";

const ROOT_NAME = "Tài liệu văn bản ban hành";

/**
 * Trang mở từ link chia sẻ nội bộ (/documents/view/:id). Phải đăng nhập, và chỉ xem được khi có quyền
 * xem nhóm chứa tài liệu - không có quyền hoặc tài liệu đã xóa đều báo "không tìm thấy".
 */
export function DocumentLinkPage() {
  const user = useAuthStore((state) => state.user);
  const documentId = Number(useParams().documentId);
  const viewerRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(viewerRef);
  const { data: doc, isLoading, isError } = useQuery({
    queryKey: ["document", documentId],
    queryFn: () => getDocument(documentId),
    enabled: !!user && Number.isFinite(documentId),
    retry: false,
  });

  if (!user) return <DocumentsLoginRequired />;

  if (isError || !Number.isFinite(documentId)) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Icon name="documents" className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-xl font-bold text-slate-900">Không tìm thấy tài liệu</h1>
          <p className="mt-2 text-sm text-slate-500">
            Tài liệu không tồn tại, đã bị xóa, hoặc bạn không có quyền xem.
          </p>
          <Link to="/documents" className="mt-6 text-sm font-medium text-brand-700 hover:underline">
            Về {ROOT_NAME}
          </Link>
        </div>
      </PageShell>
    );
  }

  const size = formatFileSize(doc?.file_size);

  return (
    <PageShell>
      <div className="mx-auto flex max-w-7xl flex-col px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <nav className="mb-3 flex min-w-0 items-center gap-1.5 text-sm text-slate-500">
          <Link to="/documents" className="shrink-0 hover:text-brand-700 hover:underline">
            {ROOT_NAME}
          </Link>
          {doc?.group_id && (
            <>
              <Icon name="chevron-right" className="h-3.5 w-3.5 shrink-0" />
              <Link to={`/documents/${doc.group_id}`} className="truncate hover:text-brand-700 hover:underline">
                {doc.group_name}
              </Link>
            </>
          )}
        </nav>

        {isLoading || !doc ? (
          <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>
        ) : (
          <>
            <div className="mb-3 flex flex-col gap-2 sm:mb-4 sm:flex-row sm:items-start sm:gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <FileTypeIcon fileName={doc.file_name} size="lg" />
                <div className="min-w-0">
                  <h1 className="break-words text-lg font-bold leading-snug text-slate-900 sm:text-xl">{doc.title}</h1>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {doc.category.name} · {doc.file_name}
                    {size && ` · ${size}`} · Sửa đổi lần cuối {formatDateTime(doc.updated_at)}
                  </p>
                  {doc.description && doc.description !== doc.title && <p className="mt-2 text-sm text-slate-600">{doc.description}</p>}
                  {doc.is_locked && (
                    <p className="mt-2 inline-flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-800">
                      <Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Tài liệu đang tạm khóa{doc.lock_reason ? `: ${doc.lock_reason}` : ""}
                        {doc.can_open && " (bạn vẫn xem được vì là người upload / Quản trị hệ thống)"}
                      </span>
                    </p>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 max-sm:justify-around max-sm:py-0">
                <FavoriteButton documentId={doc.id} active={doc.is_favorite} size="md" />
                {doc.can_open && (
                  <>
                    <CopyLinkButton documentId={doc.id} />
                    <DownloadButton documentId={doc.id} fileName={doc.file_name} />
                  </>
                )}
                <button
                  disabled={!doc.can_open}
                  type="button"
                  onClick={fullscreen.toggle}
                  title="Xem toàn màn hình (Esc để thoát)"
                  aria-label="Xem toàn màn hình"
                  className={fileIconButton}
                >
                  <Icon name="maximize" className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div
              ref={viewerRef}
              className={
                fullscreen.isFullscreen
                  ? "fixed inset-0 z-[60] bg-white"
                  : "relative h-[75vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              }
            >
              {/* Toàn màn hình che mất thanh nút phía trên -> nút thoát nổi ở góc */}
              {fullscreen.isFullscreen && (
                <button
                  type="button"
                  onClick={fullscreen.toggle}
                  title="Thoát toàn màn hình (Esc)"
                  aria-label="Thoát toàn màn hình"
                  className="absolute bottom-4 right-4 z-10 inline-flex items-center gap-1.5 rounded-lg bg-slate-900/80 px-3 py-2 text-sm font-medium text-white shadow-lg hover:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <Icon name="minimize" className="h-4 w-4" />
                  Thoát toàn màn hình
                </button>
              )}
              {doc.can_open ? (
                <DocumentViewer documentId={doc.id} fileName={doc.file_name} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                    <Icon name="lock" className="h-6 w-6" />
                  </span>
                  <p className="mt-4 font-semibold text-slate-900">Tài liệu đang tạm khóa</p>
                  <p className="mt-1 max-w-md text-sm text-slate-500">
                    Tạm thời không xem trước hay tải về được. Liên hệ người upload hoặc Quản trị hệ thống nếu cần.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}
