import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import {
  deleteDocument,
  deleteDocuments,
  downloadDocument,
  getDocumentGroup,
  getUploadConfig,
  listDocuments,
  listGroupCategories,
  updateDocument,
} from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { BlockingLoader } from "@/components/ui/BlockingLoader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { HighlightText } from "@/components/ui/HighlightText";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { checkboxClass, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { DocumentCategoryManagerModal } from "@/features/documents/components/DocumentCategoryManagerModal";
import {
  BulkDocumentAccessModal,
  DocumentAccessModal,
  DocumentStateBadges,
  LockDocumentsDialog,
  UnlockDocumentsDialog,
} from "@/features/documents/components/DocumentAccessControls";
import { DocumentGroupNotFound } from "@/features/documents/components/DocumentGroupNotFound";
import {
  draftFromDocument,
  editInputClass,
  FileEditCell,
  getDraftProblem,
  type DocumentDraft,
} from "@/features/documents/components/DocumentRowEditor";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { DocumentPreviewModal, type PreviewTarget } from "@/features/documents/components/DocumentPreviewModal";
import { CopyLinkButton, documentShareUrl, FavoriteButton, FileCell } from "@/features/documents/components/FileActions";
import { FileTypeIcon } from "@/features/documents/components/FileTypeIcon";
import { MoveToArchiveDialog } from "@/features/documents/components/MoveToArchiveDialog";
import { SortHeader } from "@/features/documents/components/SortHeader";
import { canPreview, formatFileSize } from "@/features/documents/fileTypes";
import { formatDateTime } from "@/features/documents/format";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { copyText } from "@/lib/clipboard";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import {
  DOCUMENT_STATUS_LABELS,
  type DocumentCategory,
  type DocumentSortBy,
  type DocumentState,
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

/** Chọn từ 2 tài liệu trở lên thì hiện nút Xóa nhiều */
const BULK_DELETE_MIN = 2;
const STATE_LABELS: Record<DocumentState, string> = {
  restricted: "Đang giới hạn người xem",
  locked: "Đang tạm khóa",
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
  // Các dòng đã tick (chỉ trong trang đang xem) + danh sách đang chờ xác nhận xóa nhiều
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState<IssuedDocument[] | null>(null);
  const [previewing, setPreviewing] = useState<PreviewTarget | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState<DocumentDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "brand" | "amber" } | null>(null);
  // Phân quyền xem / khóa (System Admin + người upload)
  const [accessDoc, setAccessDoc] = useState<IssuedDocument | null>(null);
  const [bulkAccessDocs, setBulkAccessDocs] = useState<IssuedDocument[] | null>(null);
  const [lockDocs, setLockDocs] = useState<IssuedDocument[] | null>(null);
  const [unlockDocs, setUnlockDocs] = useState<IssuedDocument[] | null>(null);
  const showNotice = (text: string) => setNotice({ text, tone: "brand" });
  const navigate = useNavigate();
  // Số tài liệu vừa upload, do DocumentUploadPage gửi sang; xóa khỏi lịch sử để tải lại trang không hiện nữa
  const [uploadedCount] = useState<number>(useLocation().state?.uploadedCount ?? 0);
  useEffect(() => {
    if (uploadedCount) window.history.replaceState({ ...window.history.state, usr: null }, "");
  }, [uploadedCount]);
  const groupId = Number(useParams().groupId);
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  // Chỉ nhận các lựa chọn của Pagination (10/20/50); giá trị lạ trên URL -> 20
  const pageSizeParam = Number(searchParams.get("page_size"));
  const pageSize = [10, 20, 50].includes(pageSizeParam) ? pageSizeParam : 20;
  const categoryId = Number(searchParams.get("category_id")) || undefined;
  const searchFromUrl = searchParams.get("search") ?? "";
  const sortByParam = searchParams.get("sort_by") as DocumentSortBy | null;
  const sortBy: DocumentSortBy = sortByParam && SORT_FIELDS.includes(sortByParam) ? sortByParam : "updated_at";
  const sortDir: SortDir = searchParams.get("sort_dir") === "asc" ? "asc" : "desc";
  const stateParam = searchParams.get("state");
  const stateFilter = stateParam === "restricted" || stateParam === "locked" ? stateParam : undefined;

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
    queryKey: ["documents", { groupId, search: searchFromUrl, categoryId, page, pageSize, sortBy, sortDir, stateFilter }],
    queryFn: () =>
      listDocuments({
        group_id: groupId,
        search: searchFromUrl || undefined,
        category_id: categoryId,
        page,
        page_size: pageSize,
        sort_by: sortBy,
        sort_dir: sortDir,
        state: stateFilter,
      }),
    enabled: !!user && groupQuery.isSuccess,
    placeholderData: (previous) => previous,
  });

  // Đổi trang / bộ lọc / sắp xếp -> bỏ chọn, tránh xóa nhầm dòng không còn nhìn thấy
  useEffect(() => {
    setSelectedIds(new Set());
  }, [groupId, searchFromUrl, categoryId, page, pageSize, sortBy, sortDir, stateFilter]);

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
      // Đã thay file -> bản xem trước đang nhớ là của file cũ
      if (d.newFile) queryClient.removeQueries({ queryKey: ["document-preview", d.id] });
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
  const hasFilter = !!searchFromUrl || !!categoryId || !!stateFilter;
  // Cột chọn hiện khi người xem quản lý được ít nhất 1 tài liệu trong trang (admin: tất cả; người upload:
  // tài liệu của mình). Thao tác hàng loạt chỉ tác động tài liệu họ quản lý được.
  const manageableDocs = documents.filter((d) => d.can_manage);
  const canSelect = isAdmin || manageableDocs.length > 0;
  const rowNumber = (index: number) => (page - 1) * pageSize + index + 1;
  const editingDoc = draft ? documents.find((d) => d.id === draft.id) : undefined;
  const groupName = groupQuery.data?.name ?? "";
  // Chỉ tính các dòng đã tick còn nằm trong trang hiện tại (dòng vừa bị xóa/đổi tự rơi khỏi danh sách)
  const selectedDocs = documents.filter((d) => selectedIds.has(d.id));
  const allSelected = manageableDocs.length > 0 && selectedDocs.length === manageableDocs.length;
  // Đang sửa 1 dòng thì khóa việc chọn để không xóa trúng dòng đang sửa dở
  const selectionLocked = !!draft;

  function toggleSelected(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds(allSelected ? new Set() : new Set(manageableDocs.map((d) => d.id)));
  }

  function rowCheckbox(doc: IssuedDocument) {
    return (
      <input
        type="checkbox"
        checked={selectedIds.has(doc.id)}
        onChange={() => toggleSelected(doc.id)}
        disabled={selectionLocked || !doc.can_manage}
        title={doc.can_manage ? undefined : "Chỉ người upload hoặc Quản trị hệ thống thao tác được tài liệu này"}
        aria-label={`Chọn tài liệu ${doc.title}`}
        className={checkboxClass}
      />
    );
  }

  function previewDoc(doc: IssuedDocument) {
    setPreviewing({ id: doc.id, title: doc.title, fileName: doc.file_name, fileSize: doc.file_size, shareable: true });
  }

  async function downloadDoc(doc: IssuedDocument) {
    try {
      await downloadDocument(doc.id, doc.file_name);
      queryClient.invalidateQueries({ queryKey: ["document-shortcuts"] });
    } catch (err) {
      reportError(err);
      toast.error(`Không tải được "${doc.file_name}"`);
    }
  }

  async function copyDocLink(doc: IssuedDocument) {
    if (await copyText(documentShareUrl(doc.id))) toast.success("Đã sao chép link");
    else toast.error("Không sao chép được link");
  }

  /** Điện thoại: mọi thao tác của 1 tài liệu gom vào nút "⋯" (cùng quyền với actionsFor trên bảng) */
  function mobileActionsFor(doc: IssuedDocument) {
    const busy = !!draft;
    return (
      <ActionMenu
        title={doc.title}
        description={
          <>
            {doc.description && doc.description !== doc.title && <p className="mb-1 text-slate-700">{doc.description}</p>}
            <p className="break-all text-xs">{doc.file_name}</p>
            <p className="text-xs">Sửa đổi lần cuối: {formatDateTime(doc.updated_at)}</p>
          </>
        }
        items={[
          doc.can_open && canPreview(doc.file_name) && { icon: "eye", label: "Xem nhanh", onClick: () => previewDoc(doc) },
          doc.can_open && { icon: "download", label: "Tải về", onClick: () => void downloadDoc(doc) },
          doc.can_open && { icon: "link", label: "Sao chép link", onClick: () => void copyDocLink(doc) },
          doc.can_manage && { icon: "shield", label: "Phân quyền xem", onClick: () => setAccessDoc(doc), disabled: busy },
          doc.can_manage && {
            icon: "lock",
            label: doc.is_locked ? "Mở khóa" : "Tạm khóa",
            onClick: () => (doc.is_locked ? setUnlockDocs([doc]) : setLockDocs([doc])),
            disabled: busy,
          },
          isAdmin && { icon: "edit", label: "Sửa", onClick: () => startEdit(doc), disabled: busy },
          isAdmin && { icon: "trash", label: "Xóa", onClick: () => setDeletingDoc(doc), disabled: busy, danger: true },
        ]}
      />
    );
  }

  function titleCell(doc: IssuedDocument) {
    return (
      <div className="flex items-start gap-1">
        <FavoriteButton documentId={doc.id} active={doc.is_favorite} />
        <span className="min-w-0 pt-0.5">
          <HighlightText text={doc.title} query={searchFromUrl} />
          {(doc.is_locked || (doc.can_manage && doc.is_restricted)) && (
            <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
              <DocumentStateBadges doc={doc} />
            </span>
          )}
          {doc.is_locked && doc.lock_reason && (
            <span className="mt-0.5 block text-[11px] font-normal text-amber-700">Lý do khóa: {doc.lock_reason}</span>
          )}
        </span>
      </div>
    );
  }

  function fileCell(doc: IssuedDocument) {
    return (
      <FileCell
        documentId={doc.id}
        fileName={doc.file_name}
        fileSize={doc.file_size}
        search={searchFromUrl}
        onPreview={() => previewDoc(doc)}
        lockedReason={doc.can_open ? undefined : (doc.lock_reason ?? "")}
      />
    );
  }

  /** Sao chép link: ai mở được tài liệu; Phân quyền xem / Khóa: admin + người upload; Sửa / Xóa: chỉ admin */
  function actionsFor(doc: IssuedDocument) {
    const isEditing = draft?.id === doc.id;
    return (
      <div className="flex items-center gap-0.5">
        {!isEditing && doc.can_open && <CopyLinkButton documentId={doc.id} />}
        {!isEditing && doc.can_manage && manageActionsFor(doc)}
        {isAdmin && adminActionsFor(doc)}
      </div>
    );
  }

  function manageActionsFor(doc: IssuedDocument) {
    const busy = !!draft;
    return (
      <>
        <button
          type="button"
          onClick={() => setAccessDoc(doc)}
          disabled={busy}
          title={doc.is_restricted ? "Phân quyền xem (đang giới hạn)" : "Phân quyền xem (đang theo nhóm)"}
          aria-label={`Phân quyền xem tài liệu ${doc.title}`}
          className={`${iconButton} focus-visible:ring-brand-500 ${
            doc.is_restricted ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : "hover:bg-brand-50 hover:text-brand-700"
          }`}
        >
          <Icon name="shield" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => (doc.is_locked ? setUnlockDocs([doc]) : setLockDocs([doc]))}
          disabled={busy}
          title={doc.is_locked ? "Mở khóa" : "Tạm khóa"}
          aria-label={`${doc.is_locked ? "Mở khóa" : "Tạm khóa"} tài liệu ${doc.title}`}
          className={`${iconButton} focus-visible:ring-amber-500 ${
            doc.is_locked ? "bg-amber-50 text-amber-600 hover:bg-amber-100" : "hover:bg-amber-50 hover:text-amber-600"
          }`}
        >
          <Icon name="lock" className="h-4 w-4" />
        </button>
      </>
    );
  }

  function adminActionsFor(doc: IssuedDocument) {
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
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <nav className="mb-2 flex items-center gap-1.5 text-sm text-slate-500 sm:mb-3">
          <Link to="/documents" className="hover:text-brand-700 hover:underline">
            Tài liệu văn bản ban hành
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <span className="font-medium text-slate-700">{groupName || "..."}</span>
        </nav>
        <div className="mb-3 flex items-center justify-between gap-3 sm:mb-5 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">{groupName || "Đang tải..."}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {data ? `${data.total} tài liệu` : "Đang tải danh sách tài liệu..."}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {isAdmin && (
              <Button type="button" variant="secondary" className="hidden sm:inline-flex" onClick={() => setShowCategories(true)}>
                <Icon name="folder" className="h-4 w-4" />
                Danh mục
              </Button>
            )}
            {uploadConfig?.can_upload && (
              <Button type="button" onClick={() => navigate(`/documents/${groupId}/upload`)}>
                <Icon name="upload" className="h-4 w-4" />
                Upload<span className="-ml-1 hidden sm:inline">tài liệu</span>
              </Button>
            )}
            <ActionMenu
              variant="outline"
              className="sm:hidden"
              title={groupName}
              items={[isAdmin && { icon: "folder", label: "Quản lý danh mục", onClick: () => setShowCategories(true) }]}
            />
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
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:gap-3 sm:max-lg:flex-wrap">
            <div className="flex gap-2 sm:contents">
            <div className="relative sm:max-lg:basis-full w-full sm:max-w-sm">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm theo tên tài liệu hoặc tên file..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm max-sm:h-10 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>
            <FilterButton
              open={showFilters}
              count={[categoryId, stateFilter].filter(Boolean).length}
              onClick={() => setShowFilters((v) => !v)}
            />
            </div>
            <div className={filterPanelClass(showFilters)}>
            <select
              value={categoryId ?? ""}
              aria-label="Lọc theo danh mục"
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 lg:hidden"
            >
              {SORT_FIELDS.flatMap((field) =>
                (["asc", "desc"] as SortDir[]).map((dir) => (
                  <option key={`${field}:${dir}`} value={`${field}:${dir}`}>
                    {SORT_LABELS[field]} {dir === "asc" ? "↑" : "↓"}
                  </option>
                )),
              )}
            </select>
            {(canSelect || stateFilter) && (
              <select
                value={stateFilter ?? ""}
                onChange={(e) => updateParams({ state: e.target.value || undefined, page: undefined })}
                aria-label="Lọc theo phân quyền / khóa"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 sm:w-56"
              >
                <option value="">Tất cả hiển thị</option>
                {(Object.keys(STATE_LABELS) as DocumentState[]).map((s) => (
                  <option key={s} value={s}>
                    {STATE_LABELS[s]}
                  </option>
                ))}
              </select>
            )}
            </div>
          </div>

          {selectedDocs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-brand-50/60 px-3 py-2 text-sm">
              <span className="mr-1 font-medium text-brand-800">Đã chọn {selectedDocs.length} tài liệu</span>
              <Button type="button" variant="secondary" className="!py-1" onClick={() => setBulkAccessDocs(selectedDocs)}>
                <Icon name="shield" className="h-4 w-4" />
                Phân quyền xem
              </Button>
              <Button type="button" variant="secondary" className="!py-1" onClick={() => setLockDocs(selectedDocs)}>
                <Icon name="lock" className="h-4 w-4" />
                Tạm khóa
              </Button>
              {selectedDocs.some((d) => d.is_locked) && (
                <Button
                  type="button"
                  variant="secondary"
                  className="!py-1"
                  onClick={() => setUnlockDocs(selectedDocs.filter((d) => d.is_locked))}
                >
                  <Icon name="refresh" className="h-4 w-4" />
                  Mở khóa
                </Button>
              )}
              {isAdmin && selectedDocs.length >= BULK_DELETE_MIN && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setBulkDeleting(selectedDocs)}
                  className="!border-red-200 !py-1 !text-red-600 hover:!bg-red-50 focus-visible:!ring-red-500"
                >
                  <Icon name="trash" className="h-4 w-4" />
                  Xóa {selectedDocs.length} tài liệu
                </Button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="ml-auto rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-white hover:text-slate-700"
              >
                Bỏ chọn
              </button>
            </div>
          )}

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
              {/* Cuộn trong khung để tiêu đề bảng luôn nằm trên cùng khi danh sách dài */}
              <div className="hidden max-h-[calc(100vh-15rem)] overflow-auto lg:block">
                <table className="w-full text-left text-[13px] leading-snug">
                  <thead className="sticky top-0 z-10 bg-brand-50 text-xs font-semibold uppercase tracking-wide text-slate-500 shadow-[inset_0_-1px_0_theme(colors.slate.200)]">
                    <tr>
                      {canSelect && (
                        <th className="w-10 py-2 pl-3 pr-0 text-center">
                          <SelectAllCheckbox
                            checked={allSelected}
                            indeterminate={selectedDocs.length > 0 && !allSelected}
                            disabled={selectionLocked}
                            onChange={toggleAll}
                            label="Chọn tất cả tài liệu trong trang"
                          />
                        </th>
                      )}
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
                      <th className="w-64 px-3 py-2">
                        <SortHeader label="File" field="file_name" {...sortProps} />
                      </th>
                      <th className="w-28 px-3 py-2">
                        <SortHeader label="Trạng thái" field="status" {...sortProps} />
                      </th>
                      <th className="w-36 px-3 py-2">
                        <SortHeader label="Sửa đổi lần cuối" field="updated_at" {...sortProps} />
                      </th>
                      <th className={`${isAdmin ? "w-40" : canSelect ? "w-28" : "w-14"} px-3 py-2`}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {documents.map((doc, index) => {
                      const editing = draft?.id === doc.id ? draft : null;
                      if (editing) {
                        return (
                          <tr key={doc.id} className="bg-brand-50/40 align-top">
                            <td className="py-2 pl-3 pr-0 pt-3 text-center">{rowCheckbox(doc)}</td>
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
                            <td className="max-w-[16rem] px-3 py-2">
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
                        <tr
                          key={doc.id}
                          className={`align-top ${selectedIds.has(doc.id) ? "bg-brand-50/60" : "hover:bg-slate-50/60"}`}
                        >
                          {canSelect && <td className="py-2 pl-3 pr-0 text-center">{rowCheckbox(doc)}</td>}
                          <td className="px-3 py-2 text-center text-slate-500">{rowNumber(index)}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">{titleCell(doc)}</td>
                          <td className="px-3 py-2 text-slate-600">{doc.description || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{doc.category.name}</td>
                          <td className="max-w-[16rem] px-3 py-2">{fileCell(doc)}</td>
                          <td className="px-3 py-2">
                            <StatusBadge status={doc.status} />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                            {formatDateTime(doc.updated_at)}
                          </td>
                          <td className="px-3 py-1.5">{actionsFor(doc)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile: thẻ */}
              <ul className="divide-y divide-slate-100 lg:hidden">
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
                  const size = formatFileSize(doc.file_size);
                  return (
                    <li
                      key={doc.id}
                      className={`flex items-center py-1.5 pl-3 pr-1 ${selectedIds.has(doc.id) ? "bg-brand-50/60" : ""}`}
                    >
                      {/* Nhãn bọc ngoài để vùng chạm rộng hơn ô tick */}
                      {canSelect && <label className="-ml-3 flex self-stretch py-3 pl-3 pr-2">{rowCheckbox(doc)}</label>}
                      <button
                        type="button"
                        onClick={() => previewDoc(doc)}
                        disabled={!doc.can_open || !canPreview(doc.file_name)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg py-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        <FileTypeIcon fileName={doc.file_name} size="md" />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`line-clamp-2 text-sm font-medium leading-snug ${doc.can_open ? "text-slate-900" : "text-slate-400"}`}
                          >
                            <HighlightText text={doc.title} query={searchFromUrl} />
                          </span>
                          {/* Khớp từ khóa trong tên file thì cho thấy tên file */}
                          {searchFromUrl && (
                            <span className="block truncate text-xs text-slate-500">
                              <HighlightText text={doc.file_name} query={searchFromUrl} />
                            </span>
                          )}
                          <span className="mt-0.5 block truncate text-xs text-slate-500">
                            {[doc.category.name, size, formatDateTime(doc.updated_at)].filter(Boolean).join(" · ")}
                          </span>
                          <span className="mt-1 flex flex-wrap gap-1">
                            <StatusBadge status={doc.status} />
                            {(doc.is_locked || (doc.can_manage && doc.is_restricted)) && <DocumentStateBadges doc={doc} />}
                          </span>
                          {doc.is_locked && doc.lock_reason && (
                            <span className="mt-0.5 block text-xs text-amber-700">Lý do khóa: {doc.lock_reason}</span>
                          )}
                        </span>
                      </button>
                      <FavoriteButton documentId={doc.id} active={doc.is_favorite} size="md" />
                      {mobileActionsFor(doc)}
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

      {previewing && <DocumentPreviewModal target={previewing} onClose={() => setPreviewing(null)} />}

      {bulkDeleting && (
        <MoveToArchiveDialog
          kind={`${bulkDeleting.length} tài liệu`}
          name={`${bulkDeleting.length} tài liệu đã chọn`}
          onDelete={async () => {
            await deleteDocuments(bulkDeleting.map((d) => d.id));
            setSelectedIds(new Set());
            setNotice({ text: `Đã chuyển ${bulkDeleting.length} tài liệu vào Lưu trữ.`, tone: "brand" });
          }}
          onClose={() => setBulkDeleting(null)}
        />
      )}

      {accessDoc && <DocumentAccessModal doc={accessDoc} onClose={() => setAccessDoc(null)} />}
      {bulkAccessDocs && (
        <BulkDocumentAccessModal
          docs={bulkAccessDocs}
          onDone={(text) => {
            setSelectedIds(new Set());
            showNotice(text);
          }}
          onClose={() => setBulkAccessDocs(null)}
        />
      )}
      {lockDocs && (
        <LockDocumentsDialog
          docs={lockDocs}
          onDone={(text) => {
            setSelectedIds(new Set());
            showNotice(text);
          }}
          onClose={() => setLockDocs(null)}
        />
      )}
      {unlockDocs && (
        <UnlockDocumentsDialog
          docs={unlockDocs}
          onDone={(text) => {
            setSelectedIds(new Set());
            showNotice(text);
          }}
          onClose={() => setUnlockDocs(null)}
        />
      )}

      {showCategories && (
        <DocumentCategoryManagerModal groupId={groupId} groupName={groupName} onClose={() => setShowCategories(false)} />
      )}

      {/* Đang gửi file thay thế lên Google Drive: phủ màn hình như lúc upload, không cho rời trang */}
      {saveMutation.isPending && saveMutation.variables?.newFile && (
        <BlockingLoader
          title="Đang tải file mới lên"
          message="Vui lòng chờ và không thoát trang khi file chưa tải lên xong."
        />
      )}

      {confirmReplace && draft?.newFile && !saveMutation.isPending && (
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
