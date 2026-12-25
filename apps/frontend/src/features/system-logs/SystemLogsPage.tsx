import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { listSystemLogs, type LogLevel, type LogSource, type SystemLogFilters } from "@/api/systemLogs";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { DateInput } from "@/components/ui/DateInput";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { formatLogTime, LEVELS, SOURCES, whereOf } from "@/features/system-logs/shared";
import { SystemLogDetail } from "@/features/system-logs/SystemLogDetail";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";

const NO_FILTERS = { level: "", source: "", feature: "", date_from: "", date_to: "" } as const;
type Filters = Pick<SystemLogFilters, keyof typeof NO_FILTERS>;

const FIELD_CLASS =
  "border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-200 placeholder:text-slate-500 focus:border-brand-300 focus:outline-none";

/** Đổi component dùng chung (nền trắng, bo góc) sang kiểu terminal */
const DATE_CLASS =
  "w-36 [&>div:first-child]:rounded-none [&>div:first-child]:border-slate-700 [&>div:first-child]:bg-slate-900 [&_input]:bg-transparent [&_input]:text-xs [&_input]:text-slate-200 [&_input]:placeholder:text-slate-500 [&_[role=dialog]]:[color-scheme:light]";
const PAGINATION_CLASS =
  "[&>div]:border-slate-800 [&_*]:text-xs [&_button]:rounded-none [&_button]:border-slate-700 [&_button]:text-slate-300 [&_button:hover]:bg-slate-800 [&_select]:rounded-none [&_select]:border-slate-700 [&_select]:bg-slate-900 [&_select]:text-slate-200 [&_span]:text-slate-400";

/** Trang "Nhật ký lỗi" (chỉ System Admin). Backend tự ghi, xem app/common/system_log.py.
 *  Cố ý trình bày kiểu terminal (nền tối, monospace, góc vuông), khác các trang khác - user yêu cầu. */
export function SystemLogsPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [pageSize, setPageSize] = useState(20);
  const [openId, setOpenId] = useState<number | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const params: SystemLogFilters = { ...filters, search: debouncedSearch, page, page_size: pageSize };
  const query = useQuery({
    queryKey: ["system-logs", params],
    queryFn: () => listSystemLogs(params),
    enabled: isAdmin,
    placeholderData: keepPreviousData,
    // Luôn đọc mới: mở trang này là để xem lỗi vừa xảy ra
    staleTime: 0,
    refetchOnWindowFocus: "always",
  });
  const data = query.data;

  if (!isAdmin) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Icon name="shield" className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-xl font-bold text-slate-900">Không có quyền truy cập</h1>
          <p className="mt-2 text-sm text-slate-500">Chỉ Quản trị hệ thống được xem nhật ký lỗi.</p>
          <Link to="/">
            <Button variant="secondary" className="mt-6">
              Về trang chủ
            </Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  function change(next: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
  }

  // Số bộ lọc nằm trong phần thu gọn ở điện thoại
  const panelFilters = [filters.feature, filters.source, filters.date_from, filters.date_to].filter(Boolean).length;
  const filtering = !!search || Object.values(filters).some(Boolean);
  const tabs: { value: LogLevel | ""; label: string; title?: string; count?: number }[] = [
    { value: "", label: "ALL", count: data && data.error_count + data.warning_count },
    { value: "error", label: LEVELS.error.tag, title: LEVELS.error.title, count: data?.error_count },
    { value: "warning", label: LEVELS.warning.tag, title: LEVELS.warning.title, count: data?.warning_count },
  ];

  return (
    <PageShell>
      <div className="mx-auto max-w-[96rem] px-2 py-3 sm:px-6 sm:py-6">
        <div className="border border-slate-800 bg-slate-950 [color-scheme:dark] font-mono text-xs leading-5 text-slate-300">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800 px-3 py-2">
            <h1 className="text-sm font-bold text-white">
              <span className="text-brand-300">$</span> Nhật ký lỗi
            </h1>
            <span className="hidden text-slate-500 sm:inline">
              # lưu {data?.retention_months ?? 6} tháng, tự xóa tháng quá hạn vào đầu mỗi tháng
            </span>
            <button
              type="button"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
              className="ml-auto border border-slate-700 px-2 py-0.5 max-sm:py-2 hover:border-slate-400 hover:text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-300 disabled:opacity-50"
            >
              {query.isFetching ? "[loading...]" : "[refresh]"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2">
            <div className="flex" role="group" aria-label="Mức độ">
              {tabs.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  title={tab.title}
                  aria-pressed={filters.level === tab.value}
                  onClick={() => change({ level: tab.value })}
                  className={`-ml-px border border-slate-700 px-2.5 py-1.5 first:ml-0 max-sm:py-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-300 ${
                    filters.level === tab.value ? "bg-slate-200 font-bold text-slate-950" : "hover:bg-slate-800"
                  }`}
                >
                  {tab.label}
                  {tab.count !== undefined && `(${tab.count})`}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((v) => !v)}
              className="ml-auto border border-slate-700 px-2 py-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-300 sm:hidden"
            >
              [filter{panelFilters > 0 && `:${panelFilters}`} {showFilters ? "-" : "+"}]
            </button>
            <input
              type="search"
              value={search}
              maxLength={200}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="grep: mã lỗi, nội dung, user, file, ip..."
              aria-label="Tìm trong nhật ký lỗi"
              className={`min-w-[14rem] flex-1 ${FIELD_CLASS}`}
            />
            <div className={showFilters ? "grid w-full grid-cols-2 gap-2 sm:contents" : "hidden sm:contents"}>
            <select
              value={filters.feature}
              onChange={(e) => change({ feature: e.target.value })}
              aria-label="Chức năng"
              className={FIELD_CLASS}
            >
              <option value="">feature=*</option>
              {data?.features.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={filters.source}
              onChange={(e) => change({ source: e.target.value as LogSource | "" })}
              aria-label="Nguồn lỗi"
              className={FIELD_CLASS}
            >
              <option value="">source=*</option>
              {Object.entries(SOURCES).map(([value, { tag, label }]) => (
                <option key={value} value={value}>
                  {tag} ({label})
                </option>
              ))}
            </select>
            <DateInput
              label="Từ ngày"
              placeholder="Từ ngày"
              value={filters.date_from}
              max={filters.date_to || undefined}
              onChange={(value) => change({ date_from: value })}
              className={DATE_CLASS}
            />
            <DateInput
              label="Đến ngày"
              placeholder="Đến ngày"
              value={filters.date_to}
              min={filters.date_from || undefined}
              onChange={(value) => change({ date_to: value })}
              className={DATE_CLASS}
            />
            </div>
            {filtering && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  change(NO_FILTERS);
                }}
                className="px-1 text-brand-300 hover:text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-300"
              >
                [xóa lọc]
              </button>
            )}
          </div>

          {query.isError && (
            <p className="px-3 py-2 text-red-400">
              ERROR {getErrorDetail(query.error) ?? "Không tải được nhật ký lỗi. Bấm [refresh] để thử lại."}
            </p>
          )}
          {query.isLoading && <p className="px-3 py-10 text-slate-500">loading...</p>}
          {data && data.items.length === 0 && (
            <p className="px-3 py-10 text-slate-500">
              {filtering ? "0 kết quả khớp bộ lọc." : "Chưa ghi nhận lỗi nào."}
            </p>
          )}
          {data && data.items.length > 0 && (
            <ul className={query.isPlaceholderData ? "opacity-60" : ""}>
              {data.items.map((log) => {
                const open = openId === log.id;
                const level = LEVELS[log.level];
                return (
                  <li key={log.id} className="border-b border-slate-900">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : log.id)}
                      className={`flex w-full flex-wrap gap-x-3 px-3 py-1 text-left max-sm:py-2 hover:bg-slate-900 focus:outline-none focus-visible:bg-slate-900 lg:flex-nowrap ${open ? "bg-slate-900" : ""}`}
                    >
                      <span className="shrink-0 text-slate-500">
                        {open ? "▾" : "▸"} {formatLogTime(log.last_seen_at)}
                      </span>
                      <span className={`w-[5ch] shrink-0 font-bold ${level.className}`} title={level.title}>
                        {level.tag}
                      </span>
                      <span className="shrink-0 text-brand-300 lg:w-[8ch]">[{SOURCES[log.source].tag}]</span>
                      <span className="w-full min-w-0 lg:w-auto lg:flex-1">
                        <span className="line-clamp-3 text-slate-100 [overflow-wrap:anywhere]">
                          {log.message}
                          {log.occurrences > 1 && <span className="font-bold text-amber-400"> x{log.occurrences}</span>}
                        </span>
                        <span className="block text-slate-500 [overflow-wrap:anywhere]">
                          {[whereOf(log), log.location && `at ${log.location}`].filter(Boolean).join("  ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-slate-400 lg:w-[18ch] lg:truncate lg:text-right" title={log.user_name ?? undefined}>
                        {log.username ?? "-"}
                      </span>
                      <span className="shrink-0 text-slate-600">{log.code}</span>
                    </button>
                    {open && <SystemLogDetail id={log.id} />}
                  </li>
                );
              })}
            </ul>
          )}
          {data && data.total > 0 && (
            <div className={PAGINATION_CLASS}>
              <Pagination
                page={page}
                pageSize={pageSize}
                total={data.total}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                pageSizeOptions={[20, 50, 100]}
              />
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
