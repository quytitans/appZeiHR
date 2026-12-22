import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import {
  deleteDocument,
  getDocumentGroup,
  getUploadConfig,
  listDocuments,
  listGroupCategories,
  updateDocument,
} from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { CategoryManagerModal } from "@/features/documents/components/CategoryManagerModal";
import { DocumentGroupNotFound } from "@/features/documents/components/DocumentGroupNotFound";
import {
  draftFromDocument,
  editInputClass,
  FileEditCell,
  getDraftProblem,
  type DocumentDraft,
} from "@/features/documents/components/DocumentRowEditor";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { DownloadLink } from "@/features/documents/components/DownloadLink";
import { MoveToArchiveDialog } from "@/features/documents/components/MoveToArchiveDialog";
import { SortHeader } from "@/features/documents/components/SortHeader";
import { formatDateTime } from "@/features/documents/format";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";
import {
  DOCUMENT_STATUS_LABELS,
  type DocumentCategory,
  type DocumentSortBy,
  type DocumentStatus,
  type IssuedDocument,
  type SortDir,
} from "@/types/documents";

const SORT_FIELDS: DocumentSortBy[] = ["title", "description", "category", "file_name", "status", "updated_at"];

const SORT_LABELS: Record<DocumentSortBy, string> = {
  title: "Tên tài liệu",
  description: "Mô tả",
  category: "Danh mục",
  file_name: "File",
  status: "Trạng thái",
  updated_at: "Ngày sửa đổi",
};

const STATUS_CLASSES: Record<DocumentStatus, string> = {
  new: "bg-slate-100 text-slate-700",
  approved: "bg-brand-50 text-brand-700",
};

const iconButton =
  "rounded-md p-1 text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-30";

function StatusBadge({ status }: { status: DocumentStatus }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_CLASSES[status]}`}
    >
      {DOCUMENT_STATUS_LABELS[status]}
    </span>
  );
}

/** Sửa / Xóa ở chế độ xem; Lưu / Hủy khi dòng đang sửa */
function RowActions({
  doc,
  isEditing,
  disabled,
  saving,
  onEdit,
  onDelete,
  onSave,
  onCancel,
}: {
  doc: IssuedDocument;
  isEditing: boolean;
  /** Đang sửa dòng khác -> khóa nút của dòng này */
  disabled: boolean;
  saving: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  if (isEditing) {
    return (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          title="Lưu"
          aria-label={`Lưu thay đổi tài liệu ${doc.title}`}
          className={`${iconButton} bg-brand-700 text-white hover:bg-brand-800 focus-visible:ring-brand-500`}
        >
          <Icon name={saving ? "spinner" : "check"} className={`h-4 w-4 ${saving ? "animate-spin" : ""}`} />
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          title="Hủy"
          aria-label="Hủy thay đổi"
          className={`${iconButton} hover:bg-slate-100 hover:text-slate-600 focus-visible:ring-brand-500`}
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={onEdit}
        disabled={disabled}
        title="Sửa"
        aria-label={`Sửa tài liệu ${doc.title}`}
        className={`${iconButton} hover:bg-brand-50 hover:text-brand-700 focus-visible:ring-brand-500`}
      >
        <Icon name="edit" className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={disabled}
        title="Xóa"
        aria-label={`Xóa tài liệu ${doc.title}`}
        className={`${iconButton} hover:bg-red-50 hover:text-red-600 focus-visible:ring-red-500`}
      >
        <Icon name="trash" className="h-4 w-4" />
      </button>
    </div>
  );
}

function CategorySelect({
  value,
  categories,
  onChange,
  label,
}: {
  value: number;
  categories: DocumentCategory[];
  onChange: (id: number) => void;
  label: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      className={editInputClass}
    >
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

/**
 * Bảng tài liệu của 1 nhóm nghiệp vụ (/documents/:groupId). Trạng thái search/danh mục/trang
 * lưu trên URL (giống PersonnelPage) để giữ nguyên bộ lọc khi người dùng quay lại trang.
 * Admin sửa tài liệu ngay trên dòng (kể cả thay file) và cấu hình danh mục của nhóm.
 */
export function DocumentListPage() {
  const user = useAuthStore((state) => state.user);
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const queryClient = useQueryClient();
  const [deletingDoc, setDeletingDoc] = useState<IssuedDocument | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [draft, setDraft] = useState<DocumentDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "brand" | "amber" } | null>(null);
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

  const groupQuery = useQuery({
    queryKey: ["document-group", groupId],
    queryFn: () => getDocumentGroup(groupId),
    enabled: !!user && Number.isFinite(groupId),
    retry: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ["document-categories", groupId],
    queryFn: () => listGroupCategories(groupId),
    enabled: !!user && groupQuery.isSuccess,
  });
  const categories = categoriesQuery.data ?? [];

  // Danh mục đang lọc vừa bị xóa -> bỏ lọc
  useEffect(() => {
    if (categoryId && categoriesQuery.isSuccess && !categories.some((c) => c.id === categoryId)) {
      updateParams({ category_id: undefined, page: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, categoriesQuery.isSuccess, categories]);

  const { data: uploadConfig } = useQuery({
    queryKey: ["document-upload-config"],
    queryFn: getUploadConfig,
    enabled: !!user,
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

  const saveMutation = useMutation({
    mutationFn: (d: DocumentDraft) =>
      updateDocument(d.id, {
        title: d.title.trim(),
        description: d.description.trim(),
        category_id: d.categoryId,
        file: d.newFile ?? undefined,
      }),
    onSuccess: (result, d) => {
      setConfirmReplace(false);
      setDraft(null);
      setEditError(null);
      setNotice(
        result.warning
          ? { text: result.warning, tone: "amber" }
          : { text: d.newFile ? `Đã lưu "${result.document.title}" và thay file mới.` : `Đã lưu "${result.document.title}".`, tone: "brand" },
      );
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["document-categories", groupId] });
    },
    onError: (err) => {
      setConfirmReplace(false);
      setEditError(getErrorDetail(err) ?? "Không lưu được tài liệu. Vui lòng thử lại.");
    },
  });

  function startEdit(doc: IssuedDocument) {
    setDraft(draftFromDocument(doc));
    setEditError(null);
    setNotice(null);
  }

  function cancelEdit() {
    if (saveMutation.isPending) return;
    setDraft(null);
    setEditError(null);
  }

  function patchDraft(patch: Partial<DocumentDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setEditError(null);
  }

  function requestSave() {
    if (!draft || saveMutation.isPending) return;
    const problem = getDraftProblem(draft);
    if (problem) {
      setEditError(problem);
      return;
    }
    // Thay file = xóa vĩnh viễn file cũ -> bắt xác nhận kỹ trước
    if (draft.newFile) setConfirmReplace(true);
    else saveMutation.mutate(draft);
  }

  function editKeys(e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    if (e.key === "Escape") cancelEdit();
    if (e.key === "Enter" && e.currentTarget.tagName === "INPUT") {
      e.preventDefault();
      requestSave();
    }
  }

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
  const editingDoc = draft ? documents.find((d) => d.id === draft.id) : undefined;
  const groupName = groupQuery.data?.name ?? "";

  function actionsFor(doc: IssuedDocument) {
    return (
      <RowActions
        doc={doc}
        isEditing={draft?.id === doc.id}
        disabled={!!draft && draft.id !== doc.id}
        saving={saveMutation.isPending}
        onEdit={() => startEdit(doc)}
        onDelete={() => setDeletingDoc(doc)}
        onSave={requestSave}
        onCancel={cancelEdit}
      />
    );
  }

  const errorLine = editError && (
    <p role="alert" className="text-xs text-red-600">
      {editError}
    </p>
  );

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <nav className="mb-3 flex items-center gap-1.5 text-sm text-slate-500">
          <Link to="/documents" className="hover:text-brand-700 hover:underline">
            Tài liệu văn bản ban hành
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <span className="font-medium text-slate-700">{groupName || "..."}</span>
        </nav>
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{groupName || "Đang tải..."}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {data ? `${data.total} tài liệu` : "Đang tải danh sách tài liệu..."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <Button type="button" variant="secondary" onClick={() => setShowCategories(true)}>
                <Icon name="folder" className="h-4 w-4" />
                Danh mục
              </Button>
            )}
            {uploadConfig?.can_upload && (
              <Button type="button" onClick={() => navigate(`/documents/${groupId}/upload`)}>
                <Icon name="upload" className="h-4 w-4" />
                Upload tài liệu
              </Button>
            )}
          </div>
        </div>

        {uploadedCount > 0 && !notice && (
          <p role="status" className="mb-4 rounded-lg border border-brand-200 bg-white px-4 py-3 text-sm text-brand-700">
            Đã tải lên {uploadedCount} tài liệu.
          </p>
        )}
        {notice && (
          <p
            role="status"
            className={`mb-4 rounded-lg border bg-white px-4 py-3 text-sm ${
              notice.tone === "amber" ? "border-amber-300 text-amber-800" : "border-brand-200 text-brand-700"
            }`}
          >
            {notice.text}
          </p>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-3 sm:flex-row">
            <div className="relative w-full sm:max-w-sm">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm theo tên tài liệu hoặc tên file..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>
            <select
              value={categoryId ?? ""}
              onChange={(e) => updateParams({ category_id: e.target.value || undefined, page: undefined })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 sm:w-56"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.document_count})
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 md:hidden"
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
                <table className="w-full text-left text-[13px] leading-snug">
                  <thead className="bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-12 px-3 py-2 text-center">STT</th>
                      <th className="px-3 py-2">
                        <SortHeader label="Tên tài liệu" field="title" {...sortProps} />
                      </th>
                      <th className="px-3 py-2">
                        <SortHeader label="Mô tả" field="description" {...sortProps} />
                      </th>
                      <th className="w-36 px-3 py-2">
                        <SortHeader label="Danh mục" field="category" {...sortProps} />
                      </th>
                      <th className="w-52 px-3 py-2">
                        <SortHeader label="File" field="file_name" {...sortProps} />
                      </th>
                      <th className="w-28 px-3 py-2">
                        <SortHeader label="Trạng thái" field="status" {...sortProps} />
                      </th>
                      <th className="w-36 px-3 py-2">
                        <SortHeader label="Sửa đổi lần cuối" field="updated_at" {...sortProps} />
                      </th>
                      {isAdmin && <th className="w-20 px-3 py-2">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {documents.map((doc, index) => {
                      const editing = draft?.id === doc.id ? draft : null;
                      if (editing) {
                        return (
                          <tr key={doc.id} className="bg-brand-50/40 align-top">
                            <td className="px-3 py-2 pt-3 text-center text-slate-500">{rowNumber(index)}</td>
                            <td className="px-3 py-2">
                              <input
                                value={editing.title}
                                onChange={(e) => patchDraft({ title: e.target.value })}
                                onKeyDown={editKeys}
                                maxLength={255}
                                autoFocus
                                aria-label="Tên tài liệu"
                                className={`${editInputClass} font-medium`}
                              />
                              <div className="mt-1">{errorLine}</div>
                            </td>
                            <td className="px-3 py-2">
                              <textarea
                                value={editing.description}
                                onChange={(e) => patchDraft({ description: e.target.value })}
                                onKeyDown={editKeys}
                                rows={2}
                                maxLength={5000}
                                aria-label="Mô tả"
                                className={`${editInputClass} resize-y`}
                              />
                            </td>
                            <td className="px-3 py-2">
                              <CategorySelect
                                value={editing.categoryId}
                                categories={categories}
                                onChange={(id) => patchDraft({ categoryId: id })}
                                label="Danh mục"
                              />
                            </td>
                            <td className="max-w-[13rem] px-3 py-2">
                              <FileEditCell
                                fileName={doc.file_name}
                                draft={editing}
                                config={uploadConfig}
                                onChange={patchDraft}
                              />
                            </td>
                            <td className="px-3 py-2 pt-3">
                              <StatusBadge status={doc.status} />
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 pt-3 text-slate-500">
                              {formatDateTime(doc.updated_at)}
                            </td>
                            <td className="px-3 py-2">{actionsFor(doc)}</td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={doc.id} className="align-top hover:bg-slate-50/60">
                          <td className="px-3 py-2 text-center text-slate-500">{rowNumber(index)}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">{doc.title}</td>
                          <td className="px-3 py-2 text-slate-600">{doc.description || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{doc.category.name}</td>
                          <td className="max-w-[13rem] px-3 py-2">
                            <DownloadLink documentId={doc.id} fileName={doc.file_name} textClass="text-[13px]" />
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge status={doc.status} />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                            {formatDateTime(doc.updated_at)}
                          </td>
                          {isAdmin && <td className="px-3 py-1.5">{actionsFor(doc)}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile: thẻ */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {documents.map((doc, index) => {
                  const editing = draft?.id === doc.id ? draft : null;
                  if (editing) {
                    return (
                      <li key={doc.id} className="space-y-2 bg-brand-50/40 p-3 text-[13px]">
                        <p className="text-xs text-slate-400">#{rowNumber(index)} · Đang sửa</p>
                        <label className="block text-xs font-medium text-slate-600">
                          Tên tài liệu
                          <input
                            value={editing.title}
                            onChange={(e) => patchDraft({ title: e.target.value })}
                            onKeyDown={editKeys}
                            maxLength={255}
                            className={`${editInputClass} mt-1 font-normal`}
                          />
                        </label>
                        <label className="block text-xs font-medium text-slate-600">
                          Mô tả
                          <textarea
                            value={editing.description}
                            onChange={(e) => patchDraft({ description: e.target.value })}
                            onKeyDown={editKeys}
                            rows={3}
                            maxLength={5000}
                            className={`${editInputClass} mt-1 font-normal`}
                          />
                        </label>
                        <div className="text-xs font-medium text-slate-600">
                          Danh mục
                          <div className="mt-1 font-normal">
                            <CategorySelect
                              value={editing.categoryId}
                              categories={categories}
                              onChange={(id) => patchDraft({ categoryId: id })}
                              label="Danh mục"
                            />
                          </div>
                        </div>
                        <div className="text-xs font-medium text-slate-600">
                          File
                          <div className="mt-1 text-[13px] font-normal">
                            <FileEditCell
                              fileName={doc.file_name}
                              draft={editing}
                              config={uploadConfig}
                              onChange={patchDraft}
                            />
                          </div>
                        </div>
                        {errorLine}
                        <div className="flex justify-end gap-2 pt-1">
                          <Button type="button" variant="secondary" className="!py-1.5" onClick={cancelEdit} disabled={saveMutation.isPending}>
                            Hủy
                          </Button>
                          <Button type="button" className="!py-1.5" onClick={requestSave} disabled={saveMutation.isPending}>
                            {saveMutation.isPending ? "Đang lưu..." : "Lưu"}
                          </Button>
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li key={doc.id} className="space-y-1.5 p-3 text-[13px]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-slate-400">
                            #{rowNumber(index)} &middot; {doc.category.name}
                          </p>
                          <p className="mt-0.5 font-medium text-slate-900">{doc.title}</p>
                        </div>
                        <StatusBadge status={doc.status} />
                      </div>
                      {doc.description && <p className="text-slate-600">{doc.description}</p>}
                      <DownloadLink documentId={doc.id} fileName={doc.file_name} textClass="text-[13px]" />
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-400">Sửa đổi lần cuối: {formatDateTime(doc.updated_at)}</p>
                        {isAdmin && actionsFor(doc)}
                      </div>
                    </li>
                  );
                })}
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

      {showCategories && (
        <CategoryManagerModal groupId={groupId} groupName={groupName} onClose={() => setShowCategories(false)} />
      )}

      {confirmReplace && draft?.newFile && (
        <ConfirmDialog
          tone="danger"
          title="Thay file và xóa vĩnh viễn file cũ?"
          confirmLabel="Lưu và xóa file cũ"
          confirmPhrase="XÓA VĨNH VIỄN"
          loading={saveMutation.isPending}
          message={
            <div className="space-y-2 text-left">
              <p>
                File cũ <strong className="break-all text-slate-800">{editingDoc?.file_name}</strong> sẽ bị{" "}
                <strong className="text-red-600">xóa vĩnh viễn</strong> khỏi Google Drive và thay bằng{" "}
                <strong className="break-all text-slate-800">{draft.newFile.name}</strong>.
              </p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Không khôi phục được, kể cả từ Lưu trữ hay thùng rác Google Drive.</li>
                <li>Ai đã tải file cũ về máy vẫn giữ bản đó; trên hệ thống chỉ còn file mới.</li>
              </ul>
            </div>
          }
          onConfirm={() => saveMutation.mutate(draft)}
          onCancel={() => setConfirmReplace(false)}
        />
      )}
    </PageShell>
  );
}
