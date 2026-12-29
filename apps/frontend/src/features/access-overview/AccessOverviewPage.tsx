import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { ACCESS_ADMIN_ROLES, ACCESS_OVERVIEW_KEY, getAccessOverview, hasTargets, type AccessOverview, type AccessTargets, type OverviewRule } from "@/api/access";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { KeyAccessModal } from "@/components/ui/KeyAccessModal";
import {
  DOCUMENT_ACCESS_ITEMS,
  MODULE_ACCESS_ITEMS,
  PERSONNEL_ACCESS_ITEMS,
  TRAINING_ACCESS_ITEMS,
  type AccessKeyItem,
} from "@/config/accessRegistry";
import {
  DocumentAccessModal,
  LockDocumentsDialog,
  UnlockDocumentsDialog,
  type DocumentRef,
} from "@/features/documents/components/DocumentAccessControls";
import { GroupAccessModal } from "@/features/documents/components/GroupAccessModal";
import { normalizeText } from "@/lib/text";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import { POSITION_LEVEL_LABELS } from "@/types/personnel";

/*
 * Trang "Quản lý phân quyền" (chỉ System Admin): tổng hợp hiện trạng MỌI chỗ có nút Phân quyền và sửa ngay
 * tại đây. Không có dữ liệu riêng: đọc GET /access/overview (thẳng từ DB, không cache) và sửa bằng đúng
 * popup + API của từng trang lẻ -> lưu ở đâu thì cả 2 nơi cùng cập nhật. Chức năng không có nút Phân quyền
 * là công khai theo thiết kế nên không có ở đây.
 */

type Filter = "all" | "custom" | "blocked";

type Names = { departments: Map<number, string>; positions: Map<number, string>; accounts: Map<number, { label: string; isActive: boolean }> };

function namesOf(data: AccessOverview): Names {
  return {
    departments: new Map(data.departments.map((d) => [d.id, d.name])),
    positions: new Map(data.positions.map((p) => [p.id, p.title])),
    accounts: new Map(data.accounts.map((a) => [a.id, { label: a.label, isActive: a.is_active }])),
  };
}

const CHIP_STYLE = {
  department: { title: "Phòng ban", icon: "home", className: "bg-brand-100 text-brand-800" },
  position: { title: "Chức danh", icon: "personnel", className: "bg-brand-50 text-brand-700" },
  level: { title: "Zei Level", icon: "star", className: "bg-brand-50 text-brand-700" },
  user: { title: "Tài khoản", icon: "users", className: "bg-slate-100 text-slate-700" },
} as const;

/** Ô "Ai được truy cập": phòng ban + chức danh + Zei Level + tài khoản dạng chip, hoặc câu mô tả mặc định / chặn */
function WhoCell({
  rule,
  blocked,
  emptyText,
  names,
}: {
  rule: AccessTargets;
  blocked?: boolean;
  emptyText: string;
  names: Names;
}) {
  if (blocked) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
        <Icon name="lock" className="h-3 w-3" />
        Chặn tất cả - chỉ Quản trị hệ thống
      </span>
    );
  }
  if (!hasTargets(rule)) {
    return <span className="text-xs text-slate-500">{emptyText}</span>;
  }
  const chips = [
    ...rule.department_ids.map((id) => ({ key: `d${id}`, kind: "department" as const, label: names.departments.get(id) ?? `Phòng ban #${id}`, inactive: false })),
    ...rule.position_ids.map((id) => ({ key: `p${id}`, kind: "position" as const, label: names.positions.get(id) ?? `Chức danh #${id}`, inactive: false })),
    ...rule.levels.map((level) => ({ key: `l${level}`, kind: "level" as const, label: `Level ${POSITION_LEVEL_LABELS[level]}`, inactive: false })),
    ...rule.user_ids.map((id) => {
      const account = names.accounts.get(id);
      return { key: `u${id}`, kind: "user" as const, label: account?.label ?? `Tài khoản #${id}`, inactive: account ? !account.isActive : false };
    }),
  ];
  const shown = chips.slice(0, 6);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((c) => (
        <span
          key={c.key}
          title={c.inactive ? "Tài khoản đã khóa" : CHIP_STYLE[c.kind].title}
          className={`inline-flex max-w-[12rem] items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
            CHIP_STYLE[c.kind].className
          } ${c.inactive ? "line-through opacity-60" : ""}`}
        >
          <Icon name={CHIP_STYLE[c.kind].icon} className="h-3 w-3 shrink-0" />
          <span className="truncate">{c.label}</span>
        </span>
      ))}
      {chips.length > shown.length && (
        <span
          className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500"
          title={chips.slice(shown.length).map((c) => c.label).join(", ")}
        >
          +{chips.length - shown.length}
        </span>
      )}
    </div>
  );
}

function StatusBadge({ rule }: { rule: OverviewRule }) {
  if (rule.is_blocked) return <Badge tone="red">Đang chặn</Badge>;
  if (rule.is_default) return <Badge tone="slate">Mặc định</Badge>;
  return <Badge tone="brand">Đã tùy chỉnh</Badge>;
}

function Badge({ tone, children }: { tone: "red" | "slate" | "brand" | "amber"; children: ReactNode }) {
  const cls = {
    red: "bg-red-50 text-red-700",
    slate: "bg-slate-100 text-slate-600",
    brand: "bg-brand-50 text-brand-700",
    amber: "bg-amber-50 text-amber-700",
  }[tone];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

function Section({
  title,
  description,
  icon,
  count,
  children,
}: {
  title: string;
  description: string;
  icon: IconName;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-start gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name={icon} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-slate-900">
            {title} <span className="font-normal text-slate-400">({count})</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        </div>
      </header>
      {count === 0 ? <p className="px-5 py-6 text-center text-sm text-slate-400">Không có mục nào khớp bộ lọc.</p> : children}
    </section>
  );
}

/** 1 dòng: tên + mô tả | ai được truy cập | trạng thái | thao tác. Bảng trên desktop, xếp dọc trên điện thoại. */
function Row({
  name,
  hint,
  who,
  status,
  actions,
}: {
  name: ReactNode;
  hint?: ReactNode;
  who: ReactNode;
  status: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li className="grid grid-cols-1 gap-2 px-4 py-3 sm:px-5 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_7rem_auto] md:items-center md:gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{name}</p>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 md:contents">
        <div className="min-w-0">{who}</div>
        <div>{status}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1 md:justify-end">{actions}</div>
    </li>
  );
}

const actionClass =
  "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors max-sm:min-h-[2.5rem] max-sm:px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500";

function EditButton({ onClick, label = "Sửa quyền" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className={`${actionClass} bg-brand-700 text-white hover:bg-brand-800`}>
      <Icon name="shield" className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

function OpenLink({ to, title = "Mở trang có nút phân quyền này" }: { to: string; title?: string }) {
  return (
    <Link to={to} title={title} className={`${actionClass} text-slate-500 hover:bg-slate-100 hover:text-brand-700`}>
      <Icon name="arrow-right" className="h-3.5 w-3.5" />
      Mở trang
    </Link>
  );
}

const ruleIsCustom = (rule: OverviewRule) => rule.is_blocked || !rule.is_default;

export function AccessOverviewPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editingKey, setEditingKey] = useState<AccessKeyItem | null>(null);
  const [editingGroup, setEditingGroup] = useState<{ id: number; name: string } | null>(null);
  const [editingDoc, setEditingDoc] = useState<DocumentRef | null>(null);
  const [lockingDoc, setLockingDoc] = useState<DocumentRef | null>(null);
  const [unlockingDoc, setUnlockingDoc] = useState<DocumentRef | null>(null);

  const query = useQuery({
    queryKey: ACCESS_OVERVIEW_KEY,
    queryFn: getAccessOverview,
    enabled: isAdmin,
    // Không cache: luôn tải lại khi mở trang / quay lại tab, vì quyền có thể vừa đổi ở trang khác
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
  const data = query.data;
  const names = useMemo(() => (data ? namesOf(data) : null), [data]);
  const ruleByKey = useMemo(() => new Map(data?.modules.map((m) => [m.key, m.rule]) ?? []), [data]);

  if (!isAdmin) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Icon name="shield" className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-xl font-bold text-slate-900">Không có quyền truy cập</h1>
          <p className="mt-2 text-sm text-slate-500">Chỉ Quản trị hệ thống được quản lý phân quyền.</p>
          <Link to="/">
            <Button variant="secondary" className="mt-6">
              Về trang chủ
            </Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  const keyword = normalizeText(search.trim());
  const matchesText = (...texts: (string | null | undefined)[]) =>
    !keyword || texts.some((t) => t && normalizeText(t).includes(keyword));
  const matchesFilter = (rule: OverviewRule) =>
    filter === "all" || (filter === "blocked" ? rule.is_blocked : ruleIsCustom(rule));

  const keyRows = (items: AccessKeyItem[]) =>
    items
      .map((item) => ({ item, rule: ruleByKey.get(item.key) }))
      .filter((r): r is { item: AccessKeyItem; rule: OverviewRule } => !!r.rule)
      .filter(({ item, rule }) => matchesText(item.title, item.description) && matchesFilter(rule));

  const moduleRows = keyRows(MODULE_ACCESS_ITEMS);
  const personnelRows = keyRows(PERSONNEL_ACCESS_ITEMS.filter((i) => i.key !== "personnel"));
  const documentKeyRows = keyRows(DOCUMENT_ACCESS_ITEMS);
  const trainingKeyRows = keyRows(TRAINING_ACCESS_ITEMS);
  const groupRows = (data?.groups ?? []).filter((g) => matchesText(g.name) && matchesFilter(g.rule));
  // Mọi tài liệu ở đây vốn đã khác mặc định; bộ lọc "Đang chặn" ẩn cả mục (tài liệu không có Chặn tất cả)
  const documentRows = (data?.documents ?? []).filter((d) => matchesText(d.title, d.group_name));

  const allRules = [...(data?.modules.map((m) => m.rule) ?? []), ...(data?.groups.map((g) => g.rule) ?? [])];
  const stats = {
    total: allRules.length + (data?.documents.length ?? 0),
    custom: allRules.filter((r) => !r.is_blocked && !r.is_default).length,
    blocked: allRules.filter((r) => r.is_blocked).length,
    restrictedDocs: data?.documents.filter((d) => hasTargets(d)).length ?? 0,
    lockedDocs: data?.documents.filter((d) => d.is_locked).length ?? 0,
  };

  const keySection = (rows: ReturnType<typeof keyRows>) => (
    <ul className="divide-y divide-slate-100">
      {rows.map(({ item, rule }) => (
        <Row
          key={item.key}
          name={item.title}
          hint={item.description}
          who={
            <WhoCell
              rule={rule}
              blocked={rule.is_blocked}
              emptyText={item.adminOnlyByDefault ? "Chỉ Quản trị hệ thống" : "Tất cả mọi người"}
              names={names!}
            />
          }
          status={<StatusBadge rule={rule} />}
          actions={
            <>
              <EditButton onClick={() => setEditingKey(item)} />
              <OpenLink to={item.path} />
            </>
          }
        />
      ))}
    </ul>
  );

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6 sm:items-end sm:gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <Icon name="shield" className="h-5 w-5 text-brand-700" />
              Quản lý phân quyền
            </h1>
            <p className="mt-1 hidden max-w-3xl text-sm text-slate-500 sm:block">
              Hiện trạng mọi chỗ có nút Phân quyền trong hệ thống. Sửa ở đây hay ở từng trang là một: dùng chung dữ liệu,
              lưu ở đâu thì cả hai nơi cùng cập nhật. Quản trị hệ thống luôn có mọi quyền. Chức năng không có nút Phân
              quyền là công khai theo thiết kế nên không hiện ở đây.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {query.dataUpdatedAt > 0 && (
              <span className="hidden text-xs text-slate-400 sm:inline">
                Cập nhật lúc {new Date(query.dataUpdatedAt).toLocaleTimeString("vi-VN")}
              </span>
            )}
            <Button variant="secondary" onClick={() => query.refetch()} disabled={query.isFetching} aria-label="Làm mới" className="max-sm:!px-3">
              <Icon name={query.isFetching ? "spinner" : "refresh"} className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </Button>
          </div>
        </div>

        {query.isError && (
          <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            Không tải được hiện trạng phân quyền. Bấm "Làm mới" để thử lại.
          </p>
        )}
        {query.isLoading && (
          <div className="flex justify-center py-20">
            <Icon name="spinner" className="h-6 w-6 animate-spin text-brand-500" />
          </div>
        )}

        {data && names && (
          <>
            <div className="mb-4 grid grid-cols-5 gap-1.5 sm:mb-5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
              {[
                { label: "Mục được quản lý", short: "Tổng", value: stats.total, tone: "text-slate-900" },
                { label: "Đã tùy chỉnh", short: "Tùy chỉnh", value: stats.custom, tone: "text-brand-700" },
                { label: "Đang chặn tất cả", short: "Chặn", value: stats.blocked, tone: "text-red-700" },
                { label: "Tài liệu giới hạn riêng", short: "Giới hạn", value: stats.restrictedDocs, tone: "text-brand-700" },
                { label: "Tài liệu tạm khóa", short: "Khóa", value: stats.lockedDocs, tone: "text-amber-700" },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-slate-200 bg-white px-1 py-2 shadow-sm max-sm:text-center sm:px-4 sm:py-3">
                  <p className={`text-lg font-bold leading-6 tabular-nums sm:text-2xl ${s.tone}`}>{s.value}</p>
                  <p className="truncate text-[11px] text-slate-500 sm:hidden">{s.short}</p>
                  <p className="hidden text-xs text-slate-500 sm:block">{s.label}</p>
                </div>
              ))}
            </div>

            <div className="mb-5 flex flex-col gap-3 sm:flex-row">
              <div className="relative w-full sm:max-w-sm">
                <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm theo tên chức năng, nhóm, tài liệu..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                />
              </div>
              <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm" role="group" aria-label="Lọc">
                {(
                  [
                    ["all", "Tất cả"],
                    ["custom", "Khác mặc định"],
                    ["blocked", "Đang chặn"],
                  ] as [Filter, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setFilter(value)}
                    aria-pressed={filter === value}
                    className={`rounded-md px-3 py-1.5 font-medium max-sm:flex-1 max-sm:whitespace-nowrap max-sm:px-1 max-sm:py-2 transition-colors ${
                      filter === value ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-5">
              <Section
                title="Chức năng chính"
                description="Thẻ chức năng ở trang chủ - người không được xem sẽ không thấy thẻ và không vào được trang."
                icon="database"
                count={moduleRows.length}
              >
                {keySection(moduleRows)}
              </Section>

              <Section
                title="Hồ sơ nhân sự - quyền chi tiết"
                description="Nút Phân quyền trên trang Hồ sơ nhân sự. Cần thêm quyền xem trang Hồ sơ nhân sự ở trên mới dùng được. Ai cũng luôn xem được hồ sơ của chính mình."
                icon="personnel"
                count={personnelRows.length}
              >
                {keySection(personnelRows)}
              </Section>

              <Section
                title="Tài liệu văn bản ban hành - chức năng"
                description="Nút Phân quyền Upload và Lưu trữ trên trang chọn nhóm tài liệu."
                icon="documents"
                count={documentKeyRows.length}
              >
                {keySection(documentKeyRows)}
              </Section>

              <Section
                title="Đào tạo nội bộ - quyền phụ"
                description="Chỉ có tác dụng với người đang có quyền quản lý Đào tạo nội bộ."
                icon="training"
                count={trainingKeyRows.length}
              >
                {keySection(trainingKeyRows)}
              </Section>

              <Section
                title="Tài liệu văn bản ban hành - nhóm nghiệp vụ"
                description="Ai xem được từng nhóm (và tài liệu bên trong). Nhóm mới tạo mặc định chỉ Quản trị hệ thống + chức danh mặc định."
                icon="folder"
                count={groupRows.length}
              >
                <ul className="divide-y divide-slate-100">
                  {groupRows.map((g) => (
                    <Row
                      key={g.id}
                      name={g.name}
                      hint={`${g.document_count} tài liệu`}
                      who={
                        <WhoCell
                          rule={g.rule}
                          blocked={g.rule.is_blocked}
                          emptyText="Tất cả mọi người"
                          names={names}
                        />
                      }
                      status={<StatusBadge rule={g.rule} />}
                      actions={
                        <>
                          <EditButton onClick={() => setEditingGroup({ id: g.id, name: g.name })} />
                          <OpenLink to={`/documents/${g.id}`} title="Mở nhóm tài liệu" />
                        </>
                      }
                    />
                  ))}
                </ul>
              </Section>

              {filter !== "blocked" && (
                <Section
                  title="Tài liệu có quyền riêng hoặc đang khóa"
                  description="Chỉ liệt kê tài liệu khác mặc định. Tài liệu không có ở đây = ai xem được nhóm thì xem được tài liệu. Người upload cũng đổi được quyền / khóa tài liệu của mình."
                  icon="lock"
                  count={documentRows.length}
                >
                  <ul className="divide-y divide-slate-100">
                    {documentRows.map((d) => {
                      const ref = { id: d.id, title: d.title };
                      return (
                        <Row
                          key={d.id}
                          name={d.title}
                          hint={
                            <>
                              Nhóm {d.group_name ?? "—"}
                              {d.uploaded_by_name && ` · Upload bởi ${d.uploaded_by_name}`}
                              {d.is_locked && d.lock_reason && (
                                <span className="block text-amber-700">
                                  Lý do khóa: {d.lock_reason}
                                  {d.locked_by_name && ` (${d.locked_by_name})`}
                                </span>
                              )}
                            </>
                          }
                          who={
                            <WhoCell
                              rule={d}
                              emptyText="Theo quyền của nhóm"
                              names={names}
                            />
                          }
                          status={
                            <div className="flex flex-wrap gap-1">
                              {hasTargets(d) && <Badge tone="brand">Giới hạn</Badge>}
                              {d.is_locked && <Badge tone="amber">Tạm khóa</Badge>}
                            </div>
                          }
                          actions={
                            <>
                              <EditButton onClick={() => setEditingDoc(ref)} label="Phân quyền" />
                              {d.is_locked ? (
                                <button
                                  type="button"
                                  onClick={() => setUnlockingDoc(ref)}
                                  className={`${actionClass} text-amber-700 hover:bg-amber-50`}
                                >
                                  <Icon name="lock" className="h-3.5 w-3.5" />
                                  Mở khóa
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setLockingDoc(ref)}
                                  className={`${actionClass} text-slate-600 hover:bg-slate-100`}
                                >
                                  <Icon name="lock" className="h-3.5 w-3.5" />
                                  Khóa
                                </button>
                              )}
                              {d.group_id && <OpenLink to={`/documents/${d.group_id}`} title="Mở nhóm chứa tài liệu" />}
                            </>
                          }
                        />
                      );
                    })}
                  </ul>
                </Section>
              )}
            </div>
          </>
        )}
      </div>

      {editingKey && <KeyAccessModal item={editingKey} onClose={() => setEditingKey(null)} />}
      {editingGroup && <GroupAccessModal group={editingGroup} onClose={() => setEditingGroup(null)} />}
      {editingDoc && <DocumentAccessModal doc={editingDoc} onClose={() => setEditingDoc(null)} />}
      {lockingDoc && (
        <LockDocumentsDialog docs={[lockingDoc]} onDone={(m) => toast.success(m)} onClose={() => setLockingDoc(null)} />
      )}
      {unlockingDoc && (
        <UnlockDocumentsDialog docs={[unlockingDoc]} onDone={(m) => toast.success(m)} onClose={() => setUnlockingDoc(null)} />
      )}
    </PageShell>
  );
}
