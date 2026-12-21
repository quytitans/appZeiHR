import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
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
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { DocumentGroupNotFound } from "@/features/documents/components/DocumentGroupNotFound";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { DownloadLink } from "@/features/documents/components/DownloadLink";
import { RestoreConflictDialog } from "@/features/documents/components/RestoreConflictDialog";
import { SortHeader } from "@/features/documents/components/SortHeader";
import { formatDateTime } from "@/features/documents/format";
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
function FolderContents({ groupId }: { groupId: number }) {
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
          <span className="min-w-0 pl-6 sm:pl-0">
            <DownloadLink documentId={doc.id} fileName={doc.file_name} />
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

/** 1 mục đã xóa; dưới md mỗi dòng xếp dọc thành 1 thẻ. */
function ArchiveRow({
  item,
  expanded,
  canManage,
  disabled,
  onToggle,
  onRestore,
  onPurge,
}: {
  item: ArchiveItem;
  expanded: boolean;
  /** Khôi phục / xóa vĩnh viễn - người chỉ được phân quyền xem thì không có */
  canManage: boolean;
  disabled: boolean;
  onToggle: () => void;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const isGroup = item.kind === "group";
  const mobileLabel = "mr-1 text-slate-400 md:hidden";

  return (
    <tr className="block space-y-2 p-4 align-top hover:bg-slate-50/60 md:table-row md:space-y-0 md:p-0">
      <td className="block md:table-cell md:px-4 md:py-3">
        <div className="flex items-start gap-3">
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
              item.file_name && <DownloadLink documentId={item.id} fileName={item.file_name} />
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
          <div className="flex flex-wrap gap-2">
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
  const [notice, setNotice] = useState<Notice | null>(null);
  // Mục đang chờ chọn cách xử lý vì tên nhóm đã bị nhóm khác dùng
  const [conflicting, setConflicting] = useState<{ item: ArchiveItem; conflict: GroupNameConflict } | null>(null);
  const [purging, setPurging] = useState<ArchiveItem | null>(null);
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

  if (!user) return <DocumentsLoginRequired />;
  if (infoQuery.data === null) return <DocumentGroupNotFound />;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <nav className="mb-3 flex items-center gap-1.5 text-sm text-slate-500">
          <Link to="/documents" className="hover:text-brand-700 hover:underline">
            {ROOT_NAME}
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <span className="font-medium text-slate-700">Lưu trữ</span>
        </nav>
        <div className="mb-6 flex items-center gap-3">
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
            <table className="block w-full text-left text-sm md:table">
              <thead className="hidden bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500 md:table-header-group">
                <tr>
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
                  {isAdmin && <th className="w-64 px-4 py-3">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="block divide-y divide-slate-100 md:table-row-group">
                {visibleItems.map((item) => {
                  const expanded = item.kind === "group" && expandedGroupId === item.id;
                  return (
                    <Fragment key={`${item.kind}-${item.id}`}>
                      <ArchiveRow
                        item={item}
                        expanded={expanded}
                        canManage={isAdmin}
                        disabled={restoreMutation.isPending}
                        onToggle={() => setExpandedGroupId(expanded ? null : item.id)}
                        onRestore={() => handleRestore(item)}
                        onPurge={() => {
                          setNotice(null);
                          setPurging(item);
                        }}
                      />
                      {expanded && (
                        <tr className="block bg-slate-50 md:table-row">
                          <td colSpan={isAdmin ? 5 : 4} className="block px-4 py-3 md:table-cell md:pl-16">
                            <FolderContents groupId={item.id} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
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
