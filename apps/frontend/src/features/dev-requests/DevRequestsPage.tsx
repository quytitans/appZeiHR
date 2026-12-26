import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { deleteDevRequest, getDevRequest, listDevRequests, updateDevRequestStatus } from "@/api/devRequests";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateInput, toIsoDate } from "@/components/ui/DateInput";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { DevRequestFormModal } from "@/features/dev-requests/components/DevRequestFormModal";
import { SavedImage } from "@/features/dev-requests/components/RequestImages";
import { RejectDevRequestDialog } from "@/features/dev-requests/components/RejectDevRequestDialog";
import { SortHeader } from "@/features/documents/components/SortHeader";
import { formatDateTime } from "@/features/documents/format";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { copyText } from "@/lib/clipboard";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import {
  DEV_KIND_LABELS,
  DEV_KIND_SHORT_LABELS,
  DEV_STATUS_LABELS,
  PRIORITY_LABELS,
  type DevRequest,
  type DevRequestCounts,
  type DevRequestKind,
  type DevRequestPriority,
  type DevRequestSortField,
  type DevRequestStatus,
  type DevRequestStatusFilter,
} from "@/types/devRequests";

const STATUSES = Object.keys(DEV_STATUS_LABELS) as DevRequestStatus[];
const PRIORITIES = Object.keys(PRIORITY_LABELS) as DevRequestPriority[];
const KINDS = Object.keys(DEV_KIND_LABELS) as DevRequestKind[];
const PAGE_SIZES = [10, 20, 50];
const SORT_FIELDS: DevRequestSortField[] = ["created_at", "updated_at", "title", "sender", "priority", "status"];
/** Cột mới bấm lần đầu: ngày / ưu tiên giảm dần (mới nhất, cao nhất trước), cột chữ tăng dần */
const DESC_FIRST: DevRequestSortField[] = ["created_at", "updated_at", "priority"];
type StatusTab = DevRequestStatusFilter | "all";
const STATUS_TABS: StatusTab[] = ["open", ...STATUSES, "all"];
const TAB_LABELS: Record<StatusTab, string> = {
  open: "Chưa xong",
  all: "Tất cả",
  ...DEV_STATUS_LABELS,
};

const PRIORITY_CLASSES: Record<DevRequestPriority, string> = {
  low: "bg-slate-100 text-slate-600",
  medium: "bg-brand-50 text-brand-700",
  high: "bg-red-50 text-red-700",
};

const STATUS_CLASSES: Record<DevRequestStatus, string> = {
  new: "bg-brand-50 text-brand-700 ring-brand-200",
  in_progress: "bg-amber-50 text-amber-700 ring-amber-200",
  done: "bg-brand-700 text-white ring-brand-700",
  rejected: "bg-red-50 text-red-700 ring-red-200",
};

const selectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

function PriorityBadge({ priority }: { priority: DevRequestPriority }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${PRIORITY_CLASSES[priority]}`}
    >
      {priority === "high" && <span className="h-1.5 w-1.5 rounded-full bg-red-500" />}
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

/** Đề xuất cũ chưa có loại thì không hiện nhãn */
function KindBadge({ kind }: { kind: DevRequestKind | null }) {
  if (!kind) return null;
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
        kind === "bug" ? "bg-white text-red-700 ring-red-200" : "bg-white text-brand-700 ring-brand-200"
      }`}
    >
      {DEV_KIND_SHORT_LABELS[kind]}
    </span>
  );
}

function StatusBadge({ status }: { status: DevRequestStatus }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${STATUS_CLASSES[status]}`}
    >
      {DEV_STATUS_LABELS[status]}
    </span>
  );
}

function RejectReason({ reason }: { reason: string }) {
  return (
    <p className="mt-1 line-clamp-2 text-xs text-red-700">
      <span className="font-semibold">Lý do từ chối:</span> {reason}
    </p>
  );
}

function ImageCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 whitespace-nowrap align-middle text-xs font-normal text-slate-400">
      <Icon name="image" className="h-3.5 w-3.5" />
      <span className="sr-only">Số ảnh đính kèm:</span>
      {count}
    </span>
  );
}

/** Admin đổi nhanh trạng thái ngay trên dòng */
function StatusSelect({
  request,
  onError,
  onReject,
  onFinish,
}: {
  request: DevRequest;
  onError: (message: string) => void;
  /** Chọn "Từ chối" -> mở hộp nhập lý do, chưa lưu ngay */
  onReject: (request: DevRequest) => void;
  /** Chọn "Đã xử lý" khi còn ảnh đính kèm -> xác nhận trước vì ảnh bị xóa vĩnh viễn */
  onFinish: (request: DevRequest) => void;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (status: DevRequestStatus) => updateDevRequestStatus(request.id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dev-requests"] }),
    onError: (err) => onError(getErrorDetail(err) ?? "Không đổi được trạng thái."),
  });
  return (
    <select
      value={request.status}
      onChange={(e) => {
        const next = e.target.value as DevRequestStatus;
        if (next === "rejected") onReject(request);
        else if (next === "done" && request.images.length) onFinish(request);
        else mutation.mutate(next);
      }}
      disabled={mutation.isPending}
      aria-label={`Trạng thái của ${request.title}`}
      className={`rounded-full border-0 py-0.5 pl-2 pr-7 text-[11px] font-medium ring-1 ring-inset focus:ring-2 focus:ring-brand-500 disabled:opacity-60 ${STATUS_CLASSES[request.status]}`}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s} className="bg-white text-slate-800">
          {DEV_STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

/**
 * Gửi yêu cầu / đề xuất phát triển (/dev-requests). System Admin thấy đề xuất của mọi người và đổi
 * trạng thái; người khác thấy đề xuất của chính mình. Bộ lọc lưu trên URL như các trang danh sách khác.
 */
export function DevRequestsPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [formTarget, setFormTarget] = useState<DevRequest | "new" | null>(null);
  const [viewing, setViewing] = useState<DevRequest | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [deleting, setDeleting] = useState<DevRequest | null>(null);
  const [rejecting, setRejecting] = useState<DevRequest | null>(null);
  const [finishing, setFinishing] = useState<DevRequest | null>(null);

  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const pageSizeParam = Number(searchParams.get("page_size"));
  const pageSize = PAGE_SIZES.includes(pageSizeParam) ? pageSizeParam : 20;
  // Admin mặc định chỉ xem đề xuất chưa xong (Mới + Đang xử lý); người gửi mặc định xem tất cả của mình
  const defaultTab: StatusTab = isAdmin ? "open" : "all";
  const statusParam = searchParams.get("status") as StatusTab | null;
  const statusTab: StatusTab = statusParam && STATUS_TABS.includes(statusParam) ? statusParam : defaultTab;
  const status = statusTab === "all" ? undefined : statusTab;
  const priorityParam = searchParams.get("priority") as DevRequestPriority | null;
  const priority = priorityParam && PRIORITIES.includes(priorityParam) ? priorityParam : undefined;
  const kindParam = searchParams.get("kind") as DevRequestKind | null;
  const kind = kindParam && KINDS.includes(kindParam) ? kindParam : undefined;
  const isIsoDate = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const dateFrom = isIsoDate(searchParams.get("from")) ? searchParams.get("from")! : "";
  const dateTo = isIsoDate(searchParams.get("to")) ? searchParams.get("to")! : "";
  const now = new Date();
  const monthStart = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const isThisMonth = dateFrom === monthStart && dateTo === monthEnd;
  const sortParam = searchParams.get("sort_by") as DevRequestSortField | null;
  const sortBy: DevRequestSortField = sortParam && SORT_FIELDS.includes(sortParam) ? sortParam : "created_at";
  const sortDir: "asc" | "desc" =
    searchParams.get("order") === "asc"
      ? "asc"
      : searchParams.get("order") === "desc"
        ? "desc"
        : DESC_FIRST.includes(sortBy)
          ? "desc"
          : "asc";
  const searchFromUrl = searchParams.get("search") ?? "";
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

  // Mở từ link chia sẻ (/dev-requests?id=..): điền tiêu đề vào ô tìm kiếm để hiện ngay đề xuất đó.
  // Backend chỉ trả đề xuất cho System Admin và người gửi; người khác nhận 404.
  const linkedId = Number(searchParams.get("id")) || null;
  const [highlightId, setHighlightId] = useState<number | null>(null);
  useEffect(() => {
    if (!linkedId || !user) return;
    let cancelled = false;
    getDevRequest(linkedId)
      .then((req) => {
        if (cancelled) return;
        setSearchInput(req.title);
        updateParams({
          id: undefined,
          search: req.title,
          // Xem ở tab "Tất cả" để đề xuất đã xong / bị từ chối vẫn hiện
          status: defaultTab === "all" ? undefined : "all",
          kind: undefined,
          priority: undefined,
          from: undefined,
          to: undefined,
          sort_by: undefined,
          order: undefined,
          page: undefined,
        });
        setHighlightId(req.id);
      })
      .catch((err) => {
        reportError(err);
        if (cancelled) return;
        updateParams({ id: undefined });
        toast.error(
          "Không mở được đề xuất trong link: đề xuất không tồn tại hoặc bạn không có quyền xem (chỉ người gửi và Quản trị hệ thống xem được).",
        );
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedId, user?.id]);
  useEffect(() => {
    if (highlightId === null) return;
    const timer = window.setTimeout(() => setHighlightId(null), 6000);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  // Nút vừa copy đổi sang dấu ✓ trong chốc lát
  const [copiedId, setCopiedId] = useState<number | null>(null);
  useEffect(() => {
    if (copiedId === null) return;
    const timer = window.setTimeout(() => setCopiedId(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  async function copyLink(req: DevRequest) {
    const url = `${window.location.origin}/dev-requests?id=${req.id}`;
    const ok = await copyText(url);
    if (ok) setCopiedId(req.id);
    if (ok) toast.success(`Đã copy link đề xuất "${req.title}"`);
    else toast.error(`Không copy được tự động, hãy copy thủ công: ${url}`);
  }

  useEffect(() => {
    if (debouncedSearch !== searchFromUrl) updateParams({ search: debouncedSearch || undefined, page: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { data, isLoading, isError } = useQuery({
    queryKey: [
      "dev-requests",
      {
        search: searchFromUrl,
        status,
        kind,
        priority,
        dateFrom,
        dateTo,
        sortBy,
        sortDir,
        page,
        pageSize,
      },
    ],
    queryFn: () =>
      listDevRequests({
        search: searchFromUrl || undefined,
        status,
        kind,
        priority,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort_by: sortBy,
        order: sortDir,
        page,
        page_size: pageSize,
      }),
    enabled: !!user,
    placeholderData: (previous) => previous,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteDevRequest(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["dev-requests"] });
      const title = deleting?.id === id ? deleting.title : "";
      setDeleting(null);
      setViewing(null);
      toast.success(`Đã xóa đề xuất "${title}"`);
    },
    onError: (err) => {
      setDeleting(null);
      toast.error(getErrorDetail(err) ?? "Không xóa được đề xuất.");
    },
  });

  const finishMutation = useMutation({
    mutationFn: (req: DevRequest) => updateDevRequestStatus(req.id, "done"),
    onSuccess: (req) => {
      queryClient.invalidateQueries({ queryKey: ["dev-requests"] });
      queryClient.removeQueries({ queryKey: ["dev-request-image", req.id] });
      setFinishing(null);
      toast.success(`Đã xử lý "${req.title}", ảnh đính kèm đã xóa`);
    },
    onError: (err) => {
      setFinishing(null);
      toast.error(getErrorDetail(err) ?? "Không đổi được trạng thái.");
    },
  });

  if (!user) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <h1 className="text-xl font-bold text-slate-900">Cần đăng nhập</h1>
          <Link to="/login">
            <Button className="mt-6">Đăng nhập</Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  const items = data?.items ?? [];
  const counts: DevRequestCounts = data?.counts ?? {
    all: 0,
    open: 0,
    new: 0,
    in_progress: 0,
    done: 0,
    rejected: 0,
  };
  const hasDateFilter = !!(dateFrom || dateTo);
  const hasFilter = !!(searchFromUrl || kind || priority || hasDateFilter || statusTab !== "all");
  function handleSortChange(field: DevRequestSortField) {
    const nextDir =
      field === sortBy ? (sortDir === "asc" ? "desc" : "asc") : DESC_FIRST.includes(field) ? "desc" : "asc";
    updateParams({
      sort_by: field === "created_at" && nextDir === "desc" ? undefined : field,
      order: nextDir,
      page: undefined,
    });
  }
  const sortProps = { sortBy, sortDir, onSortChange: handleSortChange };
  const rowNumber = (index: number) => (page - 1) * pageSize + index + 1;
  const tabOrder: StatusTab[] = isAdmin ? STATUS_TABS : ["all", ...STATUSES];
  const tabs = tabOrder.map((key) => ({
    key,
    label: TAB_LABELS[key],
    count: counts[key],
  }));

  const actions = (req: DevRequest) => (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={() => setViewing(req)}
        title="Xem chi tiết"
        aria-label={`Xem đề xuất ${req.title}`}
        className="rounded-md p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700"
      >
        <Icon name="eye" className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => copyLink(req)}
        title={copiedId === req.id ? "Đã copy link" : "Copy link đề xuất"}
        aria-label={`Copy link đề xuất ${req.title}`}
        className={`rounded-md p-1 hover:bg-brand-50 ${copiedId === req.id ? "text-brand-700" : "text-slate-400 hover:text-brand-700"}`}
      >
        <Icon name={copiedId === req.id ? "check" : "link"} className="h-4 w-4" />
      </button>
      {req.can_edit && (
        <button
          type="button"
          onClick={() => setFormTarget(req)}
          title="Sửa"
          aria-label={`Sửa đề xuất ${req.title}`}
          className="rounded-md p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700"
        >
          <Icon name="edit" className="h-4 w-4" />
        </button>
      )}
      {req.can_delete && (
        <>
          <button
            type="button"
            onClick={() => setDeleting(req)}
            title="Xóa"
            aria-label={`Xóa đề xuất ${req.title}`}
            className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
          >
            <Icon name="trash" className="h-4 w-4" />
          </button>
        </>
      )}
    </div>
  );

  const statusCell = (req: DevRequest) =>
    isAdmin ? (
      <StatusSelect request={req} onError={(text) => toast.error(text)} onReject={setRejecting} onFinish={setFinishing} />
    ) : (
      <StatusBadge status={req.status} />
    );

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        {/* Đầu trang nền navy - cùng tông với thẻ nổi bật ở trang chủ */}
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 p-4 text-white shadow-sm sm:mb-6 sm:gap-4 sm:p-6">
          <div className="flex min-w-0 items-start gap-4">
            <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 sm:flex">
              <Icon name="lightbulb" className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-lg font-bold leading-snug sm:text-xl">Gửi yêu cầu phát triển</h1>
              <p className="mt-1 hidden text-sm text-brand-100 sm:block">
                {isAdmin
                  ? "Toàn bộ đề xuất từ người dùng. Đổi trạng thái ngay trên danh sách để người gửi theo dõi."
                  : "Đề xuất tính năng mới, báo lỗi hoặc góp ý cải tiến. Bạn theo dõi trạng thái xử lý tại đây."}
              </p>
            </div>
          </div>
          <Button
            onClick={() => setFormTarget("new")}
            className="shrink-0 !bg-white !text-brand-700 hover:!bg-brand-50 focus-visible:!ring-offset-brand-700"
          >
            <Icon name="plus" className="h-4 w-4" />
            {isAdmin ? "Gửi đề xuất" : "Gửi yêu cầu"}
          </Button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Tab trạng thái kèm số lượng */}
          <div
            role="tablist"
            aria-label="Lọc theo trạng thái"
            className="no-scrollbar flex gap-2 overflow-x-auto border-b border-slate-200 p-3"
          >
            {tabs.map((tab) => {
              const active = tab.key === statusTab;
              return (
                <button
                  key={tab.label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() =>
                    updateParams({
                      status: tab.key === defaultTab ? undefined : tab.key,
                      page: undefined,
                    })
                  }
                  className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 ${
                    active
                      ? "border-brand-700 bg-brand-700 text-white shadow-sm"
                      : "border-slate-300 bg-white text-slate-600 shadow-sm hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 active:scale-[0.97]"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`min-w-[1.25rem] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:gap-3">
            <div className="flex gap-2 sm:contents">
            <div className="relative w-full sm:flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  isAdmin ? "Tìm theo tiêu đề, mô tả, tên hoặc tài khoản người gửi..." : "Tìm theo tiêu đề, mô tả..."
                }
                aria-label="Tìm đề xuất"
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-9 text-sm max-sm:h-10 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Xóa từ khóa"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </div>
            <FilterButton
              open={showFilters}
              count={[kind, priority, hasDateFilter].filter(Boolean).length}
              onClick={() => setShowFilters((v) => !v)}
            />
            </div>
            <div className={filterPanelClass(showFilters)}>
            <select
              value={kind ?? ""}
              onChange={(e) => updateParams({ kind: e.target.value || undefined, page: undefined })}
              aria-label="Lọc theo loại đề xuất"
              className={`${selectClass} min-w-0 sm:w-44`}
            >
              <option value="">Mọi loại</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {DEV_KIND_SHORT_LABELS[k]}
                </option>
              ))}
            </select>
            <select
              value={priority ?? ""}
              onChange={(e) =>
                updateParams({
                  priority: e.target.value || undefined,
                  page: undefined,
                })
              }
              aria-label="Lọc theo mức độ ưu tiên"
              className={`${selectClass} sm:w-48`}
            >
              <option value="">Mọi mức ưu tiên</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  Ưu tiên {PRIORITY_LABELS[p].toLowerCase()}
                </option>
              ))}
            </select>
            {/* Điện thoại không có tiêu đề cột để bấm sắp xếp */}
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(":");
                updateParams({
                  sort_by: field === "created_at" && dir === "desc" ? undefined : field,
                  order: dir,
                  page: undefined,
                });
              }}
              aria-label="Sắp xếp"
              className={`${selectClass} max-sm:col-span-2 md:hidden`}
            >
              <option value="created_at:desc">Mới gửi trước</option>
              <option value="created_at:asc">Cũ nhất trước</option>
              <option value="priority:desc">Ưu tiên cao trước</option>
              <option value="status:asc">Theo trạng thái</option>
              <option value="title:asc">Theo tiêu đề A-Z</option>
            </select>
            </div>
          </div>

          {/* Lọc theo ngày gửi */}
          <div
            className={`flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2.5 text-sm sm:flex ${showFilters ? "flex" : "hidden"}`}
          >
            <span className="mr-1 font-medium text-slate-600">Ngày gửi:</span>
            <button
              type="button"
              onClick={() =>
                updateParams(
                  isThisMonth
                    ? { from: undefined, to: undefined, page: undefined }
                    : { from: monthStart, to: monthEnd, page: undefined },
                )
              }
              aria-pressed={isThisMonth}
              className={`rounded-full border px-3 py-1 text-sm font-medium shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                isThisMonth
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-slate-300 bg-white text-slate-600 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
              }`}
            >
              Tháng này
            </button>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <span className="hidden text-slate-500 sm:inline">Từ</span>
              <DateInput
                label="Từ ngày"
                placeholder="Từ ngày"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(v) => updateParams({ from: v || undefined, page: undefined })}
                className="min-w-0 flex-1 sm:w-36 sm:flex-none"
              />
              <span className="text-slate-500">
                <span className="sm:hidden" aria-hidden="true">–</span>
                <span className="hidden sm:inline">đến</span>
              </span>
              <DateInput
                label="Đến ngày"
                placeholder="Đến ngày"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(v) => updateParams({ to: v || undefined, page: undefined })}
                className="min-w-0 flex-1 sm:w-36 sm:flex-none"
              />
            </div>
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => updateParams({ from: undefined, to: undefined, page: undefined })}
                className="rounded px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                Xóa lọc ngày
              </button>
            )}
          </div>

          {isError && <p className="px-4 py-6 text-center text-sm text-red-600">Không tải được danh sách đề xuất.</p>}

          {!isError && !isLoading && items.length === 0 && (
            <div className="flex flex-col items-center px-4 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Icon name="lightbulb" className="h-6 w-6" />
              </span>
              <p className="mt-3 text-sm text-slate-500">
                {statusTab === "open" && !searchFromUrl && !kind && !priority && !hasDateFilter
                  ? 'Không còn đề xuất nào cần xử lý. Xem tab "Tất cả" để thấy các đề xuất đã xong.'
                  : hasFilter
                    ? "Không có đề xuất phù hợp bộ lọc."
                    : isAdmin
                      ? "Chưa có đề xuất nào."
                      : 'Bạn chưa gửi đề xuất nào. Bấm "Gửi yêu cầu" để bắt đầu.'}
              </p>
            </div>
          )}

          {items.length > 0 && (
            <>
              {/* Desktop: bảng */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-[13px] leading-snug">
                  <thead className="bg-brand-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-12 px-3 py-2 text-center">STT</th>
                      <th className="min-w-[12rem] px-3 py-2">
                        <SortHeader label="Đề xuất" field="title" {...sortProps} />
                      </th>
                      {isAdmin && (
                        <th className="w-48 px-3 py-2">
                          <SortHeader label="Người gửi" field="sender" {...sortProps} />
                        </th>
                      )}
                      <th className="w-28 px-3 py-2">
                        <SortHeader label="Ưu tiên" field="priority" {...sortProps} />
                      </th>
                      <th className="w-32 px-3 py-2">
                        <SortHeader label="Trạng thái" field="status" {...sortProps} />
                      </th>
                      <th className="w-36 px-3 py-2">
                        <SortHeader label="Ngày gửi" field="created_at" {...sortProps} />
                      </th>
                      <th className="w-24 px-3 py-2">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((req, index) => (
                      <tr
                        key={req.id}
                        className={`align-top transition-colors ${
                          highlightId === req.id ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : "hover:bg-slate-50/60"
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center text-slate-500">{rowNumber(index)}</td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setViewing(req)}
                            className="text-left font-medium text-slate-900 hover:text-brand-700 hover:underline"
                          >
                            {req.title}
                            <ImageCount count={req.images.length} />
                          </button>
                          <p className="mt-0.5 line-clamp-2 text-slate-500">{req.description}</p>
                          {req.kind && (
                            <span className="mt-1 block">
                              <KindBadge kind={req.kind} />
                            </span>
                          )}
                          {req.reject_reason && <RejectReason reason={req.reject_reason} />}
                        </td>
                        {isAdmin && (
                          <td className="px-3 py-2.5">
                            <span className="block font-medium text-slate-800">
                              {req.created_by_name ?? req.created_by_username ?? "—"}
                            </span>
                            {req.created_by_name && (
                              <span className="block text-xs text-slate-400">{req.created_by_username}</span>
                            )}
                          </td>
                        )}
                        <td className="px-3 py-2.5">
                          <PriorityBadge priority={req.priority} />
                        </td>
                        <td className="px-3 py-2">{statusCell(req)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                          {formatDateTime(req.created_at)}
                        </td>
                        <td className="px-3 py-2">{actions(req)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: thẻ */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {items.map((req) => (
                  <li
                    key={req.id}
                    className={`space-y-1.5 p-3 text-[13px] ${highlightId === req.id ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setViewing(req)}
                        className="text-left text-sm font-medium text-slate-900"
                      >
                        {req.title}
                        <ImageCount count={req.images.length} />
                      </button>
                      <PriorityBadge priority={req.priority} />
                    </div>
                    <p className="line-clamp-2 text-slate-500">{req.description}</p>
                    {req.reject_reason && <RejectReason reason={req.reject_reason} />}
                    {isAdmin && (
                      <p className="text-xs text-slate-500">
                        Người gửi: {req.created_by_name ?? req.created_by_username ?? "—"}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <KindBadge kind={req.kind} />
                        {statusCell(req)}
                        <span className="text-xs text-slate-400">{formatDateTime(req.created_at)}</span>
                      </div>
                      {actions(req)}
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
              pageSizeOptions={PAGE_SIZES}
              total={data.total}
              onPageChange={(p) => updateParams({ page: p })}
              onPageSizeChange={(size) => updateParams({ page_size: size, page: undefined })}
            />
          )}
        </div>
      </div>

      {formTarget && (
        <DevRequestFormModal
          request={formTarget === "new" ? null : formTarget}
          isAdmin={isAdmin}
          onClose={() => setFormTarget(null)}
          onSaved={(text) => {
            setViewing(null);
            toast.success(text);
          }}
        />
      )}

      {viewing && (
        <Modal
          title="Chi tiết đề xuất"
          onClose={() => setViewing(null)}
          size="lg"
          footer={
            <div className="flex w-full flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => copyLink(viewing)} className="mr-auto">
                <Icon name={copiedId === viewing.id ? "check" : "link"} className="h-4 w-4" />
                {copiedId === viewing.id ? "Đã copy link" : "Copy link"}
              </Button>
              {viewing.can_delete && (
                <Button variant="ghost" className="!text-red-600 hover:!bg-red-50" onClick={() => setDeleting(viewing)}>
                  <Icon name="trash" className="h-4 w-4" />
                  Xóa
                </Button>
              )}
              {viewing.can_edit && (
                <Button variant="secondary" onClick={() => setFormTarget(viewing)}>
                  <Icon name="edit" className="h-4 w-4" />
                  Sửa
                </Button>
              )}
              <Button onClick={() => setViewing(null)} className="max-sm:hidden">Đóng</Button>
            </div>
          }
        >
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{viewing.title}</h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <KindBadge kind={viewing.kind} />
                <PriorityBadge priority={viewing.priority} />
                <StatusBadge status={viewing.status} />
              </div>
            </div>
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-slate-700">{viewing.description}</p>
            {viewing.images.length > 0 && (
              <div>
                <p className="font-medium text-slate-700">Ảnh minh họa</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {viewing.images.map((image) => (
                    <SavedImage key={image.id} requestId={viewing.id} image={image} />
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Ảnh bị xóa vĩnh viễn khi đề xuất chuyển sang &quot;{DEV_STATUS_LABELS.done}&quot;.
                </p>
              </div>
            )}
            {viewing.reject_reason && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-red-700">Lý do từ chối</p>
                <p className="mt-1 whitespace-pre-wrap text-red-800">{viewing.reject_reason}</p>
              </div>
            )}
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5 text-slate-500">
              {isAdmin && (
                <>
                  <dt>Người gửi</dt>
                  <dd className="text-slate-800">
                    {viewing.created_by_name ?? "—"}
                    {viewing.created_by_username && <span className="text-slate-400"> · {viewing.created_by_username}</span>}
                  </dd>
                </>
              )}
              <dt>Ngày gửi</dt>
              <dd className="text-slate-800">{formatDateTime(viewing.created_at)}</dd>
              <dt>Cập nhật lần cuối</dt>
              <dd className="text-slate-800">{formatDateTime(viewing.updated_at)}</dd>
            </dl>
            {!viewing.can_edit && !isAdmin && viewing.status !== "new" && (
              <p className="text-xs text-slate-400">Đề xuất đã được tiếp nhận nên không sửa / xóa được nữa.</p>
            )}
          </div>
        </Modal>
      )}

      {rejecting && (
        <RejectDevRequestDialog
          request={rejecting}
          onClose={() => setRejecting(null)}
          onDone={(text) => {
            setViewing(null);
            toast.success(text);
          }}
        />
      )}

      {finishing && (
        <ConfirmDialog
          tone="danger"
          icon="check"
          title="Chuyển sang Đã xử lý?"
          message={
            <>
              {finishing.images.length} ảnh đính kèm của <strong className="text-slate-700">{finishing.title}</strong> sẽ
              bị xóa vĩnh viễn khỏi Google Drive, không lấy lại được. Nội dung đề xuất vẫn giữ.
            </>
          }
          confirmLabel="Xác nhận"
          loading={finishMutation.isPending}
          onConfirm={() => finishMutation.mutate(finishing)}
          onCancel={() => setFinishing(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          tone="danger"
          icon="trash"
          title="Xóa đề xuất?"
          message={
            <>
              Đề xuất <strong className="text-slate-700">{deleting.title}</strong> sẽ bị xóa hẳn
              {deleting.images.length > 0 && " cùng ảnh đính kèm"}, không khôi phục được.
            </>
          }
          confirmLabel="Xóa"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deleting.id)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </PageShell>
  );
}
