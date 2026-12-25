import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import {
  getDriveStatus,
  getServerStatus,
  measureConnection,
  type LatencyCheck,
  type StatusCheck,
  type StatusLevel,
} from "@/api/systemStatus";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { formatFileSize } from "@/features/documents/fileTypes";
import { BackupStrip, formatMs, LatencyScale, LEVELS, LevelBadge, StorageRing, UsageBar } from "@/features/system-status/charts";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";

/*
 * Trang "Tình trạng hệ thống" (chỉ System Admin). Số liệu đo tại chỗ khi mở trang hoặc bấm Làm mới: không lưu DB,
 * không tự cập nhật ngầm. Ngưỡng tốt / kém nằm ở backend (system_status/service.py), riêng kết nối từ thiết bị ở
 * api/systemStatus.ts.
 */
const MEASURE_ONCE = {
  staleTime: Infinity,
  gcTime: 0,
  retry: false,
  refetchOnMount: "always",
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

const size = (bytes: number) => formatFileSize(bytes) ?? "";
const percentText = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const dateTime = (value: string) =>
  new Date(value).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

function uptimeText(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days) return `${days} ngày ${hours} giờ`;
  return hours ? `${hours} giờ ${Math.floor((seconds % 3600) / 60)} phút` : `${Math.floor(seconds / 60)} phút`;
}

export function SystemStatusPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const connection = useQuery({ queryKey: ["system-status", "connection"], queryFn: measureConnection, enabled: isAdmin, ...MEASURE_ONCE });
  const server = useQuery({ queryKey: ["system-status", "server"], queryFn: getServerStatus, enabled: isAdmin, ...MEASURE_ONCE });
  const drive = useQuery({ queryKey: ["system-status", "drive"], queryFn: getDriveStatus, enabled: isAdmin, ...MEASURE_ONCE });

  if (!isAdmin) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Icon name="activity" className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-xl font-bold text-slate-900">Không có quyền truy cập</h1>
          <p className="mt-2 text-sm text-slate-500">Chỉ Quản trị hệ thống được xem tình trạng hệ thống.</p>
          <Link to="/">
            <Button variant="secondary" className="mt-6">
              Về trang chủ
            </Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  const queries = [connection, server, drive];
  const isFetching = queries.some((q) => q.isFetching);
  const refresh = () => queries.forEach((q) => q.refetch());
  const updatedAt = Math.max(...queries.map((q) => q.dataUpdatedAt));

  const checks: { name: string; check: StatusCheck | null | undefined }[] = [
    { name: "Thiết bị của bạn → Máy chủ", check: connection.isError ? failed(connection.error) : connection.data },
    { name: "Máy chủ", check: server.isError ? failed(server.error) : null },
    { name: "Ổ đĩa máy chủ", check: server.data?.disk },
    { name: "RAM", check: server.data?.memory },
    { name: "CPU", check: server.data?.cpu },
    { name: "Database", check: server.data?.database },
    { name: "Google Drive", check: drive.isError ? failed(drive.error) : drive.data?.connection },
    { name: "Dung lượng Google Drive", check: drive.data?.storage },
    { name: "Sao lưu dữ liệu", check: drive.data?.backup },
  ];
  const issues = checks.flatMap(({ name, check }) => (check && check.level !== "good" ? [{ name, check }] : []));

  const disk = server.data?.disk;
  const storage = drive.data?.storage;
  const backup = drive.data?.backup;
  const isLocal = server.data?.env === "local";

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <Icon name="activity" className="h-5 w-5 shrink-0 text-brand-700" />
              Tình trạng hệ thống
            </h1>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              {updatedAt > 0 ? `Đo lúc ${new Date(updatedAt).toLocaleTimeString("vi-VN")}` : "Đang đo..."}
              <span className="hidden sm:inline">. Số liệu chỉ đo khi mở trang hoặc bấm Làm mới.</span>
            </p>
          </div>
          <Button variant="secondary" onClick={refresh} disabled={isFetching} aria-label="Làm mới" className="shrink-0 max-sm:!px-3">
            <Icon name={isFetching ? "spinner" : "refresh"} className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">{isFetching ? "Đang đo" : "Làm mới"}</span>
          </Button>
        </div>

        <div className="space-y-4 sm:space-y-6">
          <Verdict issues={issues} isMeasuring={queries.some((q) => q.isPending)} />

          <Card title="Kết nối" icon="link">
            <div className="grid gap-6 md:grid-cols-3 md:gap-8">
              <Connection from="Thiết bị của bạn" to="Máy chủ" query={connection} latency={connection.data} />
              <Connection from="Máy chủ" to="Database" query={server} latency={server.data?.database} />
              <Connection
                from="Máy chủ"
                to="Google Drive"
                query={drive}
                latency={drive.data?.latency}
                failure={drive.data && !drive.data.latency ? drive.data.connection.note : null}
              />
            </div>
          </Card>

          <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
            <Card title="Ổ đĩa máy chủ" icon="server" level={disk?.level}>
              <Loaded query={server} height="h-40">
                {disk && (
                  <StorageLayout
                    ring={
                      <StorageRing
                        parts={[{ percent: disk.percent, stroke: LEVELS[disk.level].stroke }]}
                        value={size(disk.free)}
                        unit="còn trống"
                      />
                    }
                    rows={[
                      { swatch: LEVELS[disk.level].bar, label: "Đã dùng", value: size(disk.used), hint: percentText(disk.percent) },
                      { swatch: "bg-brand-100", label: "Còn trống", value: size(disk.free) },
                      { label: "Tổng", value: size(disk.total) },
                    ]}
                    note={
                      isLocal
                        ? "Đang chạy trên máy dev: đây là ổ đĩa của máy này, không phải hosting."
                        : "Bản dev và production dùng chung máy chủ này. File tải lên nằm ở Google Drive, không chiếm ổ đĩa này."
                    }
                  />
                )}
              </Loaded>
            </Card>

            <Card title="Google Drive" icon="folder" level={storage?.level}>
              <Loaded query={drive} height="h-40">
                {storage ? (
                  <StorageLayout
                    ring={
                      <StorageRing
                        parts={
                          storage.total
                            ? [
                                { percent: ((storage.used - storage.trash) / storage.total) * 100, stroke: LEVELS[storage.level].stroke },
                                { percent: (storage.trash / storage.total) * 100, stroke: "stroke-brand-400" },
                              ]
                            : []
                        }
                        value={storage.free === null ? "∞" : size(storage.free)}
                        unit={storage.free === null ? "không giới hạn" : "còn trống"}
                      />
                    }
                    rows={[
                      {
                        swatch: LEVELS[storage.level].bar,
                        label: "Đang dùng",
                        value: size(storage.used - storage.trash),
                      },
                      { swatch: "bg-brand-400", label: "Thùng rác", value: size(storage.trash) },
                      ...(storage.free === null ? [] : [{ swatch: "bg-brand-100", label: "Còn trống", value: size(storage.free) }]),
                      ...(storage.total === null
                        ? []
                        : [{ label: "Tổng", value: size(storage.total), hint: `đã dùng ${percentText(storage.percent ?? 0)}` }]),
                    ]}
                    note={`Tính cả Gmail và Google Photos của ${drive.data?.account ?? "tài khoản này"}. Mã kết nối: ${
                      drive.data?.token_expires_at ? `hết hạn ${dateTime(drive.data.token_expires_at)}` : "không giới hạn thời gian"
                    }.`}
                  />
                ) : (
                  <Failure text={drive.data?.connection.note} />
                )}
              </Loaded>
            </Card>

            <Card title="Tải của máy chủ" icon="activity">
              <Loaded query={server} height="h-40">
                {server.data && (
                  <div className="space-y-6">
                    <Usage label="RAM" check={server.data.memory} detail={`${size(server.data.memory.used)} / ${size(server.data.memory.total)}`} />
                    <Usage label="CPU" check={server.data.cpu} detail={`${server.data.cpu.cores} nhân`} />
                    <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                      <Fact label="Chạy liên tục" value={uptimeText(server.data.uptime_seconds)} />
                      <Fact label="Dung lượng database" value={size(server.data.database.size)} />
                    </dl>
                  </div>
                )}
              </Loaded>
            </Card>

            <Card title="Sao lưu dữ liệu" icon="history" level={backup?.level}>
              <Loaded query={drive} height="h-40">
                {backup ? (
                  <div className="space-y-5">
                    <dl className="grid grid-cols-2 gap-4">
                      <Fact label="Bản mới nhất" value={backup.items[0] ? dateTime(backup.items[0].taken_at) : "Chưa có"} />
                      <Fact
                        label="Đang giữ trên Drive"
                        value={`${backup.items.length} bản`}
                        hint={backup.items[0] && `bản mới nhất ${size(backup.items[0].size)}`}
                      />
                    </dl>
                    <BackupStrip takenAt={backup.items.map((b) => b.taken_at)} />
                    <p className="text-xs text-slate-500">Tự chạy 2 giờ sáng mỗi ngày, mã hóa rồi lưu lên Google Drive.</p>
                  </div>
                ) : drive.data?.latency ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    Máy dev không có sao lưu tự động. Chỉ bản dev và production trên máy chủ mới có.
                  </p>
                ) : (
                  <Failure text={drive.data?.connection.note} />
                )}
              </Loaded>
            </Card>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function failed(error: unknown): StatusCheck {
  return { level: "bad", note: getErrorDetail(error) ?? "Không kết nối được tới máy chủ." };
}

function Verdict({ issues, isMeasuring }: { issues: { name: string; check: StatusCheck }[]; isMeasuring: boolean }) {
  const level: StatusLevel = issues.some((i) => i.check.level === "bad") ? "bad" : issues.length ? "warning" : "good";
  if (isMeasuring && !issues.length) {
    return (
      <section className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-live="polite">
        <Icon name="spinner" className="h-6 w-6 animate-spin text-brand-500" />
        <p className="text-sm text-slate-600">Đang đo tình trạng hệ thống...</p>
      </section>
    );
  }
  const tone = {
    good: "border-brand-700 bg-brand-700 text-white",
    warning: "border-amber-300 bg-amber-50 text-slate-900",
    bad: "border-red-300 bg-red-50 text-slate-900",
  }[level];
  const chip = { good: "bg-white/15 text-white", warning: "bg-amber-500 text-white", bad: "bg-red-600 text-white" }[level];
  return (
    <section className={`flex gap-4 rounded-xl border p-4 shadow-sm sm:p-5 ${issues.length ? "items-start" : "items-center"} ${tone}`} aria-live="polite">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${chip}`}>
        <Icon name={LEVELS[level].icon} className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <h2 className="text-base font-semibold sm:text-lg">
          {level === "good" ? "Hệ thống đang hoạt động tốt" : level === "warning" ? `${issues.length} mục cần chú ý` : `Có vấn đề ở ${issues.length} mục`}
        </h2>
        {issues.length ? (
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            {issues.map(({ name, check }) => (
              <li key={name} className="break-words">
                <span className="font-semibold text-slate-900">{name}:</span> {check.note}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-0.5 text-sm text-brand-100">Kết nối, dung lượng và tải máy chủ đều ở mức an toàn.</p>
        )}
      </div>
    </section>
  );
}

function Card({ title, icon, level, children }: { title: string; icon: IconName; level?: StatusLevel; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3 sm:mb-5">
        <h2 className="flex min-w-0 items-center gap-2 font-semibold text-slate-900">
          <Icon name={icon} className="h-5 w-5 shrink-0 text-brand-700" />
          {title}
        </h2>
        {level && <LevelBadge level={level} />}
      </div>
      {children}
    </section>
  );
}

function Failure({ text }: { text?: string | null }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-3 text-sm text-red-700">
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 break-words">{text ?? "Không đo được. Bấm Làm mới để thử lại."}</span>
    </p>
  );
}

function Loaded({ query, height, children }: { query: UseQueryResult; height: string; children: ReactNode }) {
  if (query.isPending) return <div className={`animate-pulse rounded-lg bg-slate-100 ${height}`} />;
  if (query.isError) return <Failure text={failed(query.error).note} />;
  // Đang đo lại: giữ số cũ nhưng làm mờ để biết chưa phải số mới
  return <div className={`transition-opacity ${query.isFetching ? "opacity-50" : ""}`}>{children}</div>;
}

function Connection({
  from,
  to,
  query,
  latency,
  failure,
}: {
  from: string;
  to: string;
  query: UseQueryResult;
  latency?: LatencyCheck | null;
  failure?: string | null;
}) {
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
        {from}
        <Icon name="arrow-right" className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-medium text-slate-900">{to}</span>
      </p>
      <div className="mt-2">
        <Loaded query={query} height="h-[76px]">
          {latency ? (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-2xl font-bold text-slate-900">{formatMs(latency.ms)}</span>
                <LevelBadge level={latency.level} />
              </div>
              <LatencyScale ms={latency.ms} limits={latency.limits} level={latency.level} />
            </>
          ) : (
            <Failure text={failure} />
          )}
        </Loaded>
      </div>
    </div>
  );
}

function StorageLayout({
  ring,
  rows,
  note,
}: {
  ring: ReactNode;
  rows: { swatch?: string; label: string; value: string; hint?: string }[];
  note: string;
}) {
  return (
    <>
      <div className="flex items-center gap-3 sm:gap-8">
        {ring}
        <dl className="min-w-0 flex-1 divide-y divide-slate-100 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-2 py-2">
              <dt className="flex items-center gap-2 whitespace-nowrap text-slate-600">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${row.swatch ?? ""}`} />
                {row.label}
              </dt>
              <dd className="whitespace-nowrap text-right font-semibold tabular-nums text-slate-900">
                {row.value}
                {row.hint && <span className="block text-xs font-normal text-slate-500">{row.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-4 break-words text-xs text-slate-500">{note}</p>
    </>
  );
}

function Usage({
  label,
  check,
  detail,
}: {
  label: string;
  check: StatusCheck & { percent: number; limits: [number, number] };
  detail: string;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-baseline gap-2">
          <span className="text-sm font-medium text-slate-600">{label}</span>
          <span className="text-2xl font-bold text-slate-900">{percentText(check.percent)}</span>
        </p>
        <LevelBadge level={check.level} />
      </div>
      <UsageBar percent={check.percent} limits={check.limits} level={check.level} label={label} />
      <p className="mt-2 text-xs text-slate-500">
        {detail} · Cần chú ý từ {check.limits[0]}%, kém từ {check.limits[1]}%
      </p>
    </div>
  );
}

function Fact({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base">
        {value}
        {hint && <span className="block text-xs font-normal text-slate-500">{hint}</span>}
      </dd>
    </div>
  );
}
