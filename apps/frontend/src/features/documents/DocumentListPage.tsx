import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { deleteDocument, getDocumentGroup, getUploadConfig, listDocumentCategories, listDocuments } from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { DocumentGroupNotFound } from "@/features/documents/components/DocumentGroupNotFound";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { DownloadLink } from "@/features/documents/components/DownloadLink";
import { MoveToArchiveDialog } from "@/features/documents/components/MoveToArchiveDialog";
import { SortHeader } from "@/features/documents/components/SortHeader";
import { formatDateTime } from "@/features/documents/format";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAuthStore } from "@/store/authStore";
import {
  DOCUMENT_STATUS_LABELS,
  type DocumentSortBy,
  type DocumentStatus,
  type IssuedDocument,
  type SortDir,
} from "@/types/documents";

const SORT_FIELDS: DocumentSortBy[] = ["title", "description", "file_name", "status", "updated_at"];

const SORT_LABELS: Record<DocumentSortBy, string> = {
  title: "Tên tài liệu",
  description: "Mô tả",
  file_name: "File",
  status: "Trạng thái",
  updated_at: "Ngày sửa đổi",
};

const STATUS_CLASSES: Record<DocumentStatus, string> = {
  new: "bg-slate-100 text-slate-700",
  approved: "bg-brand-50 text-brand-700",
};

function StatusBadge({ status }: { status: DocumentStatus }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASSES[status]}`}
    >
      {DOCUMENT_STATUS_LABELS[status]}
    </span>
  );
}

/** Nút Sửa (TODO: chưa có chức năng) / Xóa (chỉ hiện khi truyền onDelete) */
function RowActions({ doc, onDelete }: { doc: IssuedDocument; onDelete?: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        title="Sửa"
        aria-label={`Sửa tài liệu ${doc.title}`}
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-brand-50 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Icon name="edit" className="h-4 w-4" />
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          title="Xóa"
          aria-label={`Xóa tài liệu ${doc.title}`}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          <Icon name="trash" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/**
 * Bảng tài liệu của 1 nhóm nghiệp vụ (/documents/:groupId). Trạng thái search/danh mục/trang
 * lưu trên URL (giống PersonnelPage) để giữ nguyên bộ lọc khi người dùng quay lại trang.
 */
export function DocumentListPage() {
  const user = useAuthStore((state) => state.user);
  const canDelete = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const [deletingDoc, setDeletingDoc] = useState<IssuedDocument | null>(null);
  const navigate = useNavigate();
  // Số tài liệu vừa upload, do DocumentUploadPage gửi sang; xóa khỏi lịch sử để tải lại trang không hiện nữa
  const [uploadedCount] = useState<number>(useLocation().state?.uploadedCount ?? 0);
  useEffect(() => {
    if (uploadedCount) window.history.replaceState({ ...window.history.state, usr: null }, "");
  }, [uploadedCount]);
  const groupId = Number(useParams().groupId);
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const pageSize = Number(searchParams.get("page_size") ?? "20") || 20;
  const categoryId = Number(searchParams.get("category_id")) || undefined;
  const searchFromUrl = searchParams.get("search") ?? "";
  const sortByParam = searchParams.get("sort_by") as DocumentSortBy | null;
  const sortBy: DocumentSortBy = sortByParam && SORT_FIELDS.includes(sortByParam) ? sortByParam : "updated_at";
  const sortDir: SortDir = searchParams.get("sort_dir") === "asc" ? "asc" : "desc";

  const [searchInput, setSearchInput] = useState(searchFromUrl);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  function updateParams(patch: Record<string, string | number | undefined>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === "") next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    if (debouncedSearch !== searchFromUrl) {
      updateParams({ search: debouncedSearch || undefined, page: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { data: categories = [] } = useQuery({
    queryKey: ["document-categories"],
    queryFn: listDocumentCategories,
    enabled: !!user,
  });

  const { data: uploadConfig } = useQuery({
    queryKey: ["document-upload-config"],
    queryFn: getUploadConfig,
    enabled: !!user,
  });

  const groupQuery = useQuery({
    queryKey: ["document-group", groupId],
    queryFn: () => getDocumentGroup(groupId),
    enabled: !!user && Number.isFinite(groupId),
    retry: false,
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["documents", { groupId, search: searchFromUrl, categoryId, page, pageSize, sortBy, sortDir }],
    queryFn: () =>
      listDocuments({
        group_id: groupId,
        search: searchFromUrl || undefined,
        category_id: categoryId,
        page,
        page_size: pageSize,
        sort_by: sortBy,
        sort_dir: sortDir,
      }),
    enabled: !!user && groupQuery.isSuccess,
    placeholderData: (previous) => previous,
  });

  // Vừa xóa tài liệu cuối cùng của trang cuối -> lùi về trang trước
  useEffect(() => {
    if (data && data.page === page && page > 1 && data.items.length === 0) updateParams({ page: page - 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, page]);

  // Bấm lại cột đang sắp xếp -> đảo chiều; cột mới -> ngày sắp mới nhất trước, còn lại A→Z
  function handleSortChange(field: DocumentSortBy) {
    if (field === sortBy) {
      updateParams({ sort_dir: sortDir === "asc" ? "desc" : "asc", page: undefined });
    } else {
      updateParams({ sort_by: field, sort_dir: field === "updated_at" ? "desc" : "asc", page: undefined });
    }
  }

  const sortProps = { sortBy, sortDir, onSortChange: handleSortChange };

  if (!user) return <DocumentsLoginRequired />;

  if (groupQuery.isError || !Number.isFinite(groupId)) {
    return <DocumentGroupNotFound />;
  }

  const documents = data?.items ?? [];
  const hasFilter = !!searchFromUrl || !!categoryId;
  const rowNumber = (index: number) => (page - 1) * pageSize + index + 1;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <nav className="mb-3 flex items-center gap-1.5 text-sm text-slate-500">
          <Link to="/documents" className="hover:text-brand-700 hover:underline">
            Tài liệu văn bản ban hành
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <span className="font-medium text-slate-700">{groupQuery.data?.name ?? "..."}</span>
        </nav>
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{groupQuery.data?.name ?? "Đang tải..."}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {data ? `${data.total} tài liệu` : "Đang tải danh sách tài liệu..."}
            </p>
          </div>
          {uploadConfig?.can_upload && (
            <Button type="button" onClick={() => navigate(`/documents/${groupId}/upload`)}>
              <Icon name="upload" className="h-4 w-4" />
              Upload tài liệu
            </Button>
          )}
        </div>

        {uploadedCount > 0 && (
          <p role="status" className="mb-4 rounded-lg border border-brand-200 bg-white px-4 py-3 text-sm text-brand-700">
            Đã tải lên {uploadedCount} tài liệu.
          </p>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row">
            <div className="relative w-full sm:max-w-sm">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm theo tên tài liệu hoặc tên file..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>
            <select
              value={categoryId ?? ""}
              onChange={(e) => updateParams({ category_id: e.target.value || undefined, page: undefined })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 sm:w-56"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {/* Mobile không có header bảng để bấm -> chọn sắp xếp qua dropdown */}
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(":");
                updateParams({ sort_by: field, sort_dir: dir, page: undefined });
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 md:hidden"
            >
              {SORT_FIELDS.flatMap((field) =>
                (["asc", "desc"] as SortDir[]).map((dir) => (
                  <option key={`${field}:${dir}`} value={`${field}:${dir}`}>
                    {SORT_LABELS[field]} {dir === "asc" ? "↑" : "↓"}
                  </option>
                )),
              )}
            </select>
          </div>

          {isError && (
            <p className="px-4 py-6 text-center text-sm text-red-600">
              Không tải được danh sách tài liệu. Kiểm tra kết nối tới API backend.
            </p>
          )}

          {!isError && !isLoading && documents.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-400">
              {hasFilter ? "Không tìm thấy tài liệu phù hợp." : "Chưa có tài liệu nào."}
            </p>
          )}

          {documents.length > 0 && (
            <>
              {/* Desktop/tablet: bảng */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-14 px-4 py-3 text-center">STT</th>
                      <th className="px-4 py-3">
                        <SortHeader label="Tên tài liệu" field="title" {...sortProps} />
                      </th>
                      <th className="px-4 py-3">
                        <SortHeader label="Mô tả" field="description" {...sortProps} />
                      </th>
                      <th className="w-56 px-4 py-3">
                        <SortHeader label="File" field="file_name" {...sortProps} />
                      </th>
                      <th className="w-32 px-4 py-3">
                        <SortHeader label="Trạng thái" field="status" {...sortProps} />
                      </th>
                      <th className="w-40 px-4 py-3">
                        <SortHeader label="Ngày sửa đổi lần cuối" field="updated_at" {...sortProps} />
                      </th>
                      <th className="w-24 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {documents.map((doc, index) => (
                      <tr key={doc.id} className="align-top hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-center text-slate-500">{rowNumber(index)}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{doc.title}</p>
                          <p className="mt-0.5 text-xs text-slate-400">{doc.category.name}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{doc.description || "—"}</td>
                        <td className="max-w-[14rem] px-4 py-3">
                          <DownloadLink documentId={doc.id} fileName={doc.file_name} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={doc.status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {formatDateTime(doc.updated_at)}
                        </td>
                        <td className="px-3 py-2">
                          <RowActions doc={doc} onDelete={canDelete ? () => setDeletingDoc(doc) : undefined} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: thẻ */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {documents.map((doc, index) => (
                  <li key={doc.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-400">
                          #{rowNumber(index)} &middot; {doc.category.name}
                        </p>
                        <p className="mt-0.5 font-medium text-slate-900">{doc.title}</p>
                      </div>
                      <StatusBadge status={doc.status} />
                    </div>
                    {doc.description && <p className="text-sm text-slate-600">{doc.description}</p>}
                    <DownloadLink documentId={doc.id} fileName={doc.file_name} />
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs text-slate-400">Sửa đổi lần cuối: {formatDateTime(doc.updated_at)}</p>
                      <RowActions doc={doc} onDelete={canDelete ? () => setDeletingDoc(doc) : undefined} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {data && data.total > 0 && (
            <Pagination
              page={page}
              pageSize={pageSize}
              total={data.total}
              onPageChange={(p) => updateParams({ page: p })}
              onPageSizeChange={(size) => updateParams({ page_size: size, page: undefined })}
            />
          )}
        </div>
      </div>

      {deletingDoc && (
        <MoveToArchiveDialog
          kind="tài liệu"
          name={deletingDoc.title}
          onDelete={() => deleteDocument(deletingDoc.id)}
          onClose={() => setDeletingDoc(null)}
        />
      )}
    </PageShell>
  );
}
