import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import {
  getDocumentArchiveInfo,
  getGroupNameConflict,
  listArchivedGroupDocuments,
  listDocumentArchive,
  purgeArchiveItem,
  restoreArchiveItem,
  type RestoreOptions,
} from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { BlockingLoader } from "@/components/ui/BlockingLoader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { checkboxClass, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { DocumentGroupNotFound } from "@/features/documents/components/DocumentGroupNotFound";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { DocumentPreviewModal, type PreviewTarget } from "@/features/documents/components/DocumentPreviewModal";
import { FileCell } from "@/features/documents/components/FileActions";
import { RestoreConflictDialog } from "@/features/documents/components/RestoreConflictDialog";
import { SortHeader } from "@/features/documents/components/SortHeader";
import { formatDateTime } from "@/features/documents/format";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { matchesAllWords } from "@/lib/text";
import { useAuthStore } from "@/store/authStore";
import type { ArchiveItem, GroupNameConflict, SortDir } from "@/types/documents";

const ROOT_NAME = "Tài liệu văn bản ban hành";

type ArchiveSortBy = "name" | "kind" | "origin" | "deleted_at";

const SORT_LABELS: Record<ArchiveSortBy, string> = {
  name: "Tên",
  kind: "Loại",
  origin: "Vị trí ban đầu",
  deleted_at: "Đã xóa",
};
const SORT_FIELDS = Object.keys(SORT_LABELS) as ArchiveSortBy[];

const kindLabel = (item: ArchiveItem) => (item.kind === "group" ? "Thư mục" : "Tài liệu");
const originLabel = (item: ArchiveItem) =>
  item.kind === "group" ? ROOT_NAME : (item.origin_group_name ?? "Chưa phân nhóm");

function compareItems(a: ArchiveItem, b: ArchiveItem, field: ArchiveSortBy): number {
  switch (field) {
    case "name":
      return a.name.localeCompare(b.name, "vi", { numeric: true });
    case "kind":
      return kindLabel(a).localeCompare(kindLabel(b), "vi");
    case "origin":
      return originLabel(a).localeCompare(originLabel(b), "vi", { numeric: true });
    case "deleted_at":
      return a.deleted_at.localeCompare(b.deleted_at);
  }
}

/** Chọn từ 2 mục trở lên thì hiện nút Khôi phục / Xóa vĩnh viễn hàng loạt */
const BULK_MIN = 2;

/** Nhóm và tài liệu có thể trùng id nên khóa chọn gồm cả loại */
const itemKey = (item: ArchiveItem) => `${item.kind}-${item.id}`;

type BulkAction = "restore" | "purge";

type Notice = { tone: "success" | "error"; text: string };

const NOTICE_CLASSES: Record<Notice["tone"], string> = {
  success: "border-brand-200 bg-white text-brand-700",
  error: "border-red-200 bg-red-50 text-red-700",
};

function Origin({ item }: { item: ArchiveItem }) {
  if (item.kind === "group") return <>{originLabel(item)}</>;
  return (
    <>
      <span className="inline-flex items-center gap-1.5">
        <Icon name="folder" className="h-4 w-4 shrink-0 text-slate-400" />
        {originLabel(item)}
      </span>
      {item.origin_group_deleted && <span className="block text-xs text-amber-700">Nhóm này cũng đã xóa</span>}
    </>
  );
}

/** Tài liệu bên trong 1 thư mục đã xóa (chỉ xem) */
function FolderContents({ groupId, onPreview }: { groupId: number; onPreview: (target: PreviewTarget) => void }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["document-archive", "group", groupId],
    queryFn: () => listArchivedGroupDocuments(groupId),
  });

  if (isLoading) return <p className="text-sm text-slate-400">Đang tải...</p>;
  if (isError) return <p className="text-sm text-red-600">Không tải được tài liệu trong thư mục.</p>;
  if (!data?.length) return <p className="text-sm text-slate-400">Thư mục không có tài liệu.</p>;
  return (
    <ul className="space-y-2">
      {data.map((doc) => (
        <li key={doc.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
          <span className="flex min-w-0 items-center gap-2 text-sm text-slate-700 sm:w-1/2">
            <Icon name="documents" className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate" title={doc.title}>
              {doc.title}
            </span>
          </span>
          <span className="min-w-0 pl-6 sm:w-80 sm:pl-0">
            <FileCell
              documentId={doc.id}
              fileName={doc.file_name}
              fileSize={doc.file_size}
              onPreview={() =>
                onPreview({ id: doc.id, title: doc.title, fileName: doc.file_name, fileSize: doc.file_size, shareable: false })
              }
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Nội dung cảnh báo trước khi xóa vĩnh viễn: mất những gì và hậu quả */
function PurgeWarning({ item }: { item: ArchiveItem }) {
  const { data: documents } = useQuery({
    queryKey: ["document-archive", "group", item.id],
    queryFn: () => listArchivedGroupDocuments(item.id),
    enabled: item.kind === "group" && !!item.document_count,
  });

  return (
    <div className="space-y-3 text-left">
      <p>
        Bạn sắp xóa {item.kind === "group" ? "thư mục" : "tài liệu"}{" "}
        <strong className="break-words text-slate-900">{item.name}</strong>
        {!!item.document_count && (
          <>
            {" "}
            và <strong className="text-red-600">{item.document_count} tài liệu bên trong</strong>
          </>
        )}
        .
      </p>
      {!!documents?.length && (
        <ul className="max-h-32 list-disc space-y-1 overflow-y-auto rounded-lg bg-slate-50 py-2 pl-7 pr-3 text-slate-700">
          {documents.map((doc) => (
            <li key={doc.id} className="break-words">
              {doc.title}
            </li>
          ))}
        </ul>
      )}
      <ul className="list-disc space-y-1 rounded-lg border border-red-200 bg-red-50 py-3 pl-7 pr-3 text-red-700">
        <li>Thông tin và file gốc trên Google Drive đều bị xóa.</li>
        <li>
          <strong>Không thể khôi phục</strong>, kể cả quản trị viên.
        </li>
        <li>Nếu còn cần, hãy bấm Hủy và tải file về trước.</li>
      </ul>
    </div>
  );
}

/** Cảnh báo trước khi xóa vĩnh viễn nhiều mục cùng lúc */
function BulkPurgeWarning({ items }: { items: ArchiveItem[] }) {
  const groups = items.filter((i) => i.kind === "group");
  const innerCount = groups.reduce((sum, g) => sum + (g.document_count ?? 0), 0);
  const parts = [
    groups.length && `${groups.length} thư mục`,
    items.length - groups.length && `${items.length - groups.length} tài liệu`,
  ].filter(Boolean);

  return (
    <div className="space-y-3 text-left">
      <p>
        Bạn sắp xóa <strong className="text-slate-900">{parts.join(" và ")}</strong>
        {innerCount > 0 && (
          <>
            , gồm cả <strong className="text-red-600">{innerCount} tài liệu bên trong thư mục</strong>
          </>
        )}
        .
      </p>
      <ul className="list-disc space-y-1 rounded-lg border border-red-200 bg-red-50 py-3 pl-7 pr-3 text-red-700">
        <li>Thông tin và file gốc trên Google Drive đều bị xóa.</li>
        <li>
          <strong>Không thể khôi phục</strong>, kể cả quản trị viên.
        </li>
        <li>Nếu còn cần, hãy bấm Hủy và tải file về trước.</li>
      </ul>
    </div>
  );
}

/** 1 mục đã xóa; dưới md mỗi dòng xếp dọc thành 1 thẻ. */
function ArchiveRow({
  item,
  expanded,
  canManage,
  disabled,
  selected,
  onSelect,
  rowNumber,
  onToggle,
  onRestore,
  onPurge,
  onPreview,
}: {
  item: ArchiveItem;
  expanded: boolean;
  /** Khôi phục / xóa vĩnh viễn - người chỉ được phân quyền xem thì không có */
  canManage: boolean;
  disabled: boolean;
  /** Đã tick để khôi phục / xóa vĩnh viễn hàng loạt */
  selected: boolean;
  onSelect: () => void;
  /** Số thứ tự trong danh sách đang hiển thị */
  rowNumber: number;
  onToggle: () => void;
  onRestore: () => void;
  onPurge: () => void;
  onPreview: () => void;
}) {
  const isGroup = item.kind === "group";
  const mobileLabel = "mr-1 text-slate-400 md:hidden";
  const checkbox = (
    <input
      type="checkbox"
      checked={selected}
      onChange={onSelect}
      disabled={disabled}
      aria-label={`Chọn ${item.name}`}
      className={checkboxClass}
    />
  );

  return (
    <tr
      className={`block space-y-2 p-4 align-top md:table-row md:space-y-0 md:p-0 ${
        selected ? "bg-brand-50/60" : "hover:bg-slate-50/60"
      }`}
    >
      {canManage && <td className="hidden py-3 pl-4 pr-0 text-center md:table-cell">{checkbox}</td>}
      <td className="hidden px-3 py-3 text-center text-slate-500 md:table-cell">{rowNumber}</td>
      <td className="block md:table-cell md:px-4 md:py-3">
        <div className="flex items-start gap-3">
          {/* Mobile: mỗi dòng là 1 thẻ, ô tick + số thứ tự nằm đầu thẻ */}
          <span className="flex items-center gap-2 pt-2.5 md:hidden">
            {canManage && checkbox}
            <span className="text-xs text-slate-400">#{rowNumber}</span>
          </span>
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              isGroup ? "bg-amber-100 text-amber-700" : "bg-brand-50 text-brand-700"
            }`}
          >
            <Icon name={isGroup ? "folder" : "documents"} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="break-words font-medium text-slate-900">{item.name}</p>
            {isGroup ? (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={expanded}
                className="inline-flex items-center gap-1 rounded text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                {item.document_count} tài liệu
                <Icon
                  name="chevron-right"
                  className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-90" : ""}`}
                />
              </button>
            ) : (
              item.file_name && (
                <div className="mt-0.5 max-w-xs">
                  <FileCell documentId={item.id} fileName={item.file_name} fileSize={item.file_size} onPreview={onPreview} />
                </div>
              )
            )}
          </div>
        </div>
      </td>
      <td className="block text-slate-600 md:table-cell md:px-4 md:py-3">
        <span className={mobileLabel}>Loại:</span>
        {kindLabel(item)}
      </td>
      <td className="block text-slate-600 md:table-cell md:px-4 md:py-3">
        <span className={mobileLabel}>Vị trí ban đầu:</span>
        <Origin item={item} />
      </td>
      <td className="block text-slate-600 md:table-cell md:px-4 md:py-3">
        <span className={mobileLabel}>Đã xóa:</span>
        {formatDateTime(item.deleted_at)}
        {item.deleted_by && <span className="block break-words text-xs text-slate-400">bởi {item.deleted_by}</span>}
      </td>
      {canManage && (
        <td className="block md:table-cell md:px-4 md:py-2.5">
          {/* Desktop: 2 nút luôn nằm cùng 1 dòng; mobile (thẻ) được xuống dòng */}
          <div className="flex flex-wrap gap-2 md:flex-nowrap">
            <button
              type="button"
              onClick={onRestore}
              disabled={disabled}
              aria-label={`Khôi phục ${item.name}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand-200 bg-white px-2.5 py-1.5 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Icon name="refresh" className="h-3.5 w-3.5" />
              Khôi phục
            </button>
            <button
              type="button"
              onClick={onPurge}
              disabled={disabled}
              aria-label={`Xóa vĩnh viễn ${item.name}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
              Xóa vĩnh viễn
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}

/** Lưu trữ = thùng rác của phân hệ (/documents/archive): nhóm và tài liệu đã xóa. */
export function DocumentArchivePage() {
  const user = useAuthStore((state) => state.user);
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const [expandedGroupId, setExpandedGroupId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<ArchiveSortBy>("deleted_at");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Mục đang chờ chọn cách xử lý vì tên nhóm đã bị nhóm khác dùng
  const [conflicting, setConflicting] = useState<{ item: ArchiveItem; conflict: GroupNameConflict } | null>(null);
  const [purging, setPurging] = useState<ArchiveItem | null>(null);
  // Chọn nhiều: khóa itemKey; danh sách chờ xác nhận xóa vĩnh viễn; tiến trình khi đang chạy hàng loạt
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkPurging, setBulkPurging] = useState<ArchiveItem[] | null>(null);
  const [previewing, setPreviewing] = useState<PreviewTarget | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{ action: BulkAction; done: number; total: number } | null>(
    null,
  );
  const queryClient = useQueryClient();

  // Quyền xem do backend quyết định (admin + người được phân quyền)
  const infoQuery = useQuery({
    queryKey: ["document-archive", "info"],
    queryFn: getDocumentArchiveInfo,
    enabled: !!user,
  });

  const { data: items = [], isLoading, isError } = useQuery({
    queryKey: ["document-archive"],
    queryFn: listDocumentArchive,
    enabled: !!infoQuery.data,
  });

  // API trả toàn bộ mục (mới xóa đứng trước) nên lọc + sắp xếp ngay tại trình duyệt
  const visibleItems = useMemo(() => {
    const direction = sortDir === "asc" ? 1 : -1;
    return items
      .filter((item) => matchesAllWords(`${item.name} ${item.file_name ?? ""}`, search))
      .sort((a, b) => direction * compareItems(a, b, sortBy));
  }, [items, search, sortBy, sortDir]);

  // Bấm lại cột đang sắp xếp -> đảo chiều; cột mới -> ngày xóa mới nhất trước, còn lại A→Z
  function handleSortChange(field: ArchiveSortBy) {
    if (field === sortBy) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else {
      setSortBy(field);
      setSortDir(field === "deleted_at" ? "desc" : "asc");
    }
  }

  const sortProps = { sortBy, sortDir, onSortChange: handleSortChange };

  const restoreMutation = useMutation({
    mutationFn: ({ item, options }: { item: ArchiveItem; options?: RestoreOptions }) =>
      restoreArchiveItem(item, options),
    onSuccess: (groupName, { item, options }) => {
      setConflicting(null);
      let text = `Đã khôi phục "${item.name}" về ${groupName ? `nhóm "${groupName}"` : "danh sách tài liệu"}.`;
      if (item.kind === "group") {
        text = options?.merge_into_group_id
          ? `Đã chuyển các tài liệu trong thư mục "${item.name}" vào nhóm "${groupName}".`
          : `Đã khôi phục nhóm "${groupName}".`;
      } else if (item.origin_group_deleted && !options?.merge_into_group_id) {
        text = `Đã khôi phục "${item.name}" vào nhóm mới "${groupName}". Các tài liệu khác của nhóm cũ vẫn nằm trong Lưu trữ.`;
      }
      setNotice({ tone: "success", text });
    },
    onError: (error, { item }) => {
      const conflict = getGroupNameConflict(error);
      if (conflict) setConflicting({ item, conflict });
      // Hộp chọn đang mở thì lỗi hiện ngay trong hộp
      else if (!conflicting)
        setNotice({
          tone: "error",
          text: getErrorDetail(error) ?? `Không khôi phục được "${item.name}". Vui lòng thử lại.`,
        });
    },
    onSettled: () => {
      for (const key of ["document-archive", "document-groups", "document-group", "documents"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const purgeMutation = useMutation({
    mutationFn: purgeArchiveItem,
    onSuccess: (_, item) => setNotice({ tone: "success", text: `Đã xóa vĩnh viễn "${item.name}".` }),
    onError: (error, item) =>
      setNotice({
        tone: "error",
        text: getErrorDetail(error) ?? `Không xóa được "${item.name}". Vui lòng thử lại.`,
      }),
    onSettled: () => {
      setPurging(null);
      queryClient.invalidateQueries({ queryKey: ["document-archive"] });
    },
  });

  function handleRestore(item: ArchiveItem) {
    setNotice(null);
    restoreMutation.mutate({ item });
  }

  // Đổi từ khóa tìm / sắp xếp / số dòng mỗi trang -> về trang 1
  useEffect(() => {
    setPage(1);
  }, [search, sortBy, sortDir, pageSize]);

  // Phân trang tại trình duyệt; vừa xử lý hết mục của trang cuối -> lùi về trang còn dữ liệu
  const totalPages = Math.max(1, Math.ceil(visibleItems.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = visibleItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  // Đổi trang / tìm / sắp xếp -> bỏ chọn, tránh thao tác lên mục không còn nhìn thấy
  useEffect(() => {
    setSelectedKeys(new Set());
  }, [search, sortBy, sortDir, page, pageSize]);

  // Chỉ tính mục đã tick đang hiển thị (mục vừa bị xử lý tự rơi khỏi danh sách)
  const selectedItems = pageItems.filter((item) => selectedKeys.has(itemKey(item)));
  const allSelected = pageItems.length > 0 && selectedItems.length === pageItems.length;
  const busy = restoreMutation.isPending || !!bulkProgress;

  function toggleSelected(item: ArchiveItem) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      const key = itemKey(item);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAll() {
    setSelectedKeys(allSelected ? new Set() : new Set(pageItems.map(itemKey)));
  }

  /**
   * Khôi phục / xóa vĩnh viễn lần lượt từng mục bằng API của 1 mục, có thanh tiến trình. Mục lỗi được
   * giữ nguyên dấu tick để người dùng xử lý tiếp; mục trùng tên nhóm phải khôi phục riêng để chọn cách xử lý.
   */
  async function runBulk(action: BulkAction, targets: ArchiveItem[]) {
    setNotice(null);
    setBulkPurging(null);
    // Khôi phục thư mục trước: tài liệu của chính thư mục đó sau đó về đúng nhóm cũ, không tạo nhóm trùng tên
    const ordered =
      action === "restore" ? [...targets].sort((a, b) => Number(b.kind === "group") - Number(a.kind === "group")) : targets;
    const conflicts: ArchiveItem[] = [];
    const failures: { item: ArchiveItem; reason: string }[] = [];
    setBulkProgress({ action, done: 0, total: ordered.length });
    for (const [index, item] of ordered.entries()) {
      try {
        if (action === "restore") await restoreArchiveItem(item);
        else await purgeArchiveItem(item);
      } catch (error) {
        reportError(error);
        if (action === "restore" && getGroupNameConflict(error)) conflicts.push(item);
        else failures.push({ item, reason: getErrorDetail(error) ?? "Lỗi không xác định." });
      }
      setBulkProgress({ action, done: index + 1, total: ordered.length });
    }
    setBulkProgress(null);
    for (const key of ["document-archive", "document-groups", "document-group", "documents"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }

    const remaining = [...conflicts, ...failures.map((f) => f.item)];
    setSelectedKeys(new Set(remaining.map(itemKey)));
    const succeeded = ordered.length - remaining.length;
    const verb = action === "restore" ? "khôi phục" : "xóa vĩnh viễn";
    const lines = [succeeded > 0 ? `Đã ${verb} ${succeeded}/${ordered.length} mục.` : `Chưa ${verb} được mục nào.`];
    if (conflicts.length) {
      lines.push(
        `${conflicts.length} mục trùng tên với nhóm đang có (${conflicts.map((c) => `"${c.name}"`).join(", ")}): bấm Khôi phục ở từng dòng để chọn cách xử lý.`,
      );
    }
    if (failures.length) {
      lines.push(`${failures.length} mục bị lỗi, vẫn đang được chọn - "${failures[0].item.name}": ${failures[0].reason}`);
    }
    setNotice({ tone: remaining.length ? "error" : "success", text: lines.join(" ") });
  }

  if (!user) return <DocumentsLoginRequired />;
  if (infoQuery.data === null) return <DocumentGroupNotFound />;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <nav className="mb-3 flex items-center gap-1.5 text-sm text-slate-500">
          <Link to="/documents" className="hover:text-brand-700 hover:underline">
            {ROOT_NAME}
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <span className="font-medium text-slate-700">Lưu trữ</span>
        </nav>
        <div className="mb-4 flex items-center gap-3 sm:mb-6">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Icon name="trash" className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Lưu trữ</h1>
            <p className="text-sm text-slate-500">Nhóm nghiệp vụ và tài liệu đã xóa.</p>
          </div>
        </div>

        {notice && (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            className={`mb-4 rounded-lg border px-4 py-3 text-sm ${NOTICE_CLASSES[notice.tone]}`}
          >
            {notice.text}
          </p>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {items.length > 0 && (
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row">
              <div className="relative w-full sm:max-w-sm">
                <Icon
                  name="search"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm theo tên tài liệu, thư mục..."
                  aria-label="Tìm trong Lưu trữ"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                />
              </div>
              {/* Mobile không có header bảng để bấm -> chọn sắp xếp qua dropdown */}
              <select
                value={`${sortBy}:${sortDir}`}
                onChange={(e) => {
                  const [field, dir] = e.target.value.split(":");
                  setSortBy(field as ArchiveSortBy);
                  setSortDir(dir as SortDir);
                }}
                aria-label="Sắp xếp"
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
              {isAdmin && selectedItems.length >= BULK_MIN && (
                <div className="flex flex-wrap gap-2 sm:ml-auto">
                  <Button
                    type="button"
                    variant="secondary"
                    className="!py-2"
                    disabled={busy}
                    onClick={() => runBulk("restore", selectedItems)}
                  >
                    <Icon name="refresh" className="h-4 w-4" />
                    Khôi phục {selectedItems.length} mục
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      setNotice(null);
                      setBulkPurging(selectedItems);
                    }}
                    className="!border-red-200 !py-2 !text-red-600 hover:!bg-red-50 focus-visible:!ring-red-500"
                  >
                    <Icon name="trash" className="h-4 w-4" />
                    Xóa vĩnh viễn {selectedItems.length} mục
                  </Button>
                </div>
              )}
            </div>
          )}
          {(isError || infoQuery.isError) && (
            <p className="px-4 py-6 text-center text-sm text-red-600">
              Không tải được Lưu trữ. Kiểm tra kết nối tới API backend.
            </p>
          )}
          {(isLoading || infoQuery.isLoading) && <p className="px-4 py-10 text-center text-sm text-slate-400">Đang tải...</p>}
          {infoQuery.data && !isLoading && !isError && items.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-400">Lưu trữ đang trống.</p>
          )}
          {items.length > 0 && visibleItems.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-400">Không tìm thấy mục phù hợp.</p>
          )}
          {visibleItems.length > 0 && (
            // Cuộn trong khung để tiêu đề bảng luôn nằm trên cùng khi danh sách dài
            <div className="md:max-h-[calc(100vh-17rem)] md:overflow-auto">
            <table className="block w-full text-left text-sm md:table">
              <thead className="hidden bg-brand-50 text-xs font-semibold uppercase tracking-wide text-slate-500 shadow-[inset_0_-1px_0_theme(colors.slate.200)] md:sticky md:top-0 md:z-10 md:table-header-group">
                <tr>
                  {isAdmin && (
                    <th className="w-10 py-3 pl-4 pr-0 text-center">
                      <SelectAllCheckbox
                        checked={allSelected}
                        indeterminate={selectedItems.length > 0 && !allSelected}
                        disabled={busy}
                        onChange={toggleAll}
                        label="Chọn tất cả mục trong trang"
                      />
                    </th>
                  )}
                  <th className="w-12 px-3 py-3 text-center">STT</th>
                  <th className="px-4 py-3">
                    <SortHeader label={SORT_LABELS.name} field="name" {...sortProps} />
                  </th>
                  <th className="w-28 px-4 py-3">
                    <SortHeader label={SORT_LABELS.kind} field="kind" {...sortProps} />
                  </th>
                  <th className="w-56 px-4 py-3">
                    <SortHeader label={SORT_LABELS.origin} field="origin" {...sortProps} />
                  </th>
                  <th className="w-44 px-4 py-3">
                    <SortHeader label={SORT_LABELS.deleted_at} field="deleted_at" {...sortProps} />
                  </th>
                  {/* w-px + nowrap: cột co vừa đúng 2 nút thao tác, phần dư nhường cho cột Tên */}
                  {isAdmin && <th className="w-px whitespace-nowrap px-4 py-3">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="block divide-y divide-slate-100 md:table-row-group">
                {pageItems.map((item, index) => {
                  const expanded = item.kind === "group" && expandedGroupId === item.id;
                  return (
                    <Fragment key={`${item.kind}-${item.id}`}>
                      <ArchiveRow
                        item={item}
                        expanded={expanded}
                        canManage={isAdmin}
                        disabled={busy}
                        selected={selectedKeys.has(itemKey(item))}
                        onSelect={() => toggleSelected(item)}
                        rowNumber={(currentPage - 1) * pageSize + index + 1}
                        onToggle={() => setExpandedGroupId(expanded ? null : item.id)}
                        onRestore={() => handleRestore(item)}
                        onPreview={() =>
                          setPreviewing({
                            id: item.id,
                            title: item.name,
                            fileName: item.file_name ?? "",
                            fileSize: item.file_size,
                            shareable: false,
                          })
                        }
                        onPurge={() => {
                          setNotice(null);
                          setPurging(item);
                        }}
                      />
                      {expanded && (
                        <tr className="block bg-slate-50 md:table-row">
                          <td colSpan={isAdmin ? 7 : 5} className="block px-4 py-3 md:table-cell md:pl-16">
                            <FolderContents groupId={item.id} onPreview={setPreviewing} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
          {visibleItems.length > 0 && (
            <Pagination
              page={currentPage}
              pageSize={pageSize}
              total={visibleItems.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </div>
      </div>

      {purging && (
        <ConfirmDialog
          tone="danger"
          title="Xóa vĩnh viễn?"
          confirmLabel="Xóa vĩnh viễn"
          confirmPhrase="XÓA VĨNH VIỄN"
          message={<PurgeWarning item={purging} />}
          loading={purgeMutation.isPending}
          onConfirm={() => purgeMutation.mutate(purging)}
          onCancel={() => setPurging(null)}
        />
      )}

      {previewing && <DocumentPreviewModal target={previewing} onClose={() => setPreviewing(null)} />}

      {bulkPurging && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa vĩnh viễn ${bulkPurging.length} mục?`}
          confirmLabel="Xóa vĩnh viễn"
          confirmPhrase="XÓA VĨNH VIỄN"
          message={<BulkPurgeWarning items={bulkPurging} />}
          onConfirm={() => runBulk("purge", bulkPurging)}
          onCancel={() => setBulkPurging(null)}
        />
      )}

      {bulkProgress && (
        <BlockingLoader
          title={bulkProgress.action === "restore" ? "Đang khôi phục" : "Đang xóa vĩnh viễn"}
          message="Vui lòng chờ và không thoát trang khi chưa xử lý xong."
          icon={bulkProgress.action === "restore" ? "refresh" : "trash"}
          progress={bulkProgress}
          unit="mục"
        />
      )}

      {conflicting && (
        <RestoreConflictDialog
          item={conflicting.item}
          conflict={conflicting.conflict}
          loading={restoreMutation.isPending}
          error={
            restoreMutation.isError && !getGroupNameConflict(restoreMutation.error)
              ? (getErrorDetail(restoreMutation.error) ?? "Không khôi phục được. Vui lòng thử lại.")
              : null
          }
          onSubmit={(options) => restoreMutation.mutate({ item: conflicting.item, options })}
          onClose={() => setConflicting(null)}
        />
      )}
    </PageShell>
  );
}
