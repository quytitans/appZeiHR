import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { listDevAccounts, switchDevAccount, type DevAccount } from "@/api/devTools";
import { Icon } from "@/components/ui/Icon";
import { getErrorDetail } from "@/lib/errors";
import { getViewAs } from "@/lib/viewAs";
import { matchesAllWords } from "@/lib/text";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import { ROLE_LABELS } from "@/types/auth";

/**
 * TẠM THỜI - CHỈ ĐỂ TEST: chọn bất kỳ tài khoản nào trong DB local để vào thử, không cần mật khẩu của họ.
 * Chỉ hiện khi chạy dev (import.meta.env.DEV), không có trong bản build production; backend cũng chỉ có API
 * này khi APP_ENV=local (app/modules/dev_tools).
 * Khi hoàn thiện app: xóa file này, api/devTools.ts, dòng <DevRoleSwitcher /> trong PageShell.tsx và dev_tools.
 */

/** Mật khẩu admin của máy dev này, đặt trong .env (repo công khai nên không ghi ở đây). */
const DEV_ADMIN_PASSWORD: string = (import.meta.env.DEV && import.meta.env.VITE_DEV_ADMIN_PASSWORD) || "";

const accountName = (acc: DevAccount) => acc.full_name ?? (acc.username === "admin" ? "System Admin" : acc.username);

const accountNote = (acc: DevAccount) =>
  [acc.username, acc.position_title ?? ROLE_LABELS[acc.role], acc.department_name].filter(Boolean).join(" · ");

export function DevRoleSwitcher() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const setAuth = useAuthStore((state) => state.setAuth);
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [pendingId, setPendingId] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const accounts = useQuery({
    queryKey: ["dev-accounts"],
    queryFn: () => listDevAccounts(DEV_ADMIN_PASSWORD),
    enabled: import.meta.env.DEV && open && !!DEV_ADMIN_PASSWORD,
    retry: false,
  });

  const results = useMemo(() => {
    const list = accounts.data ?? [];
    const kw = keyword.trim();
    return kw ? list.filter((a) => matchesAllWords(`${accountName(a)} ${accountNote(a)} ${ROLE_LABELS[a.role]}`, kw)) : list;
  }, [accounts.data, keyword]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!import.meta.env.DEV || getViewAs()) return null;

  async function switchTo(account: DevAccount) {
    if (pendingId !== null) return;
    setPendingId(account.id);
    try {
      const { token, user: nextUser } = await switchDevAccount(account.id, DEV_ADMIN_PASSWORD);
      queryClient.clear();
      setAuth(token, nextUser);
      setOpen(false);
      toast.success(`Đang dùng tài khoản ${accountName(account)}`);
    } catch (err) {
      toast.error(getErrorDetail(err) ?? `Không vào được tài khoản ${account.username}`);
    } finally {
      setPendingId(null);
    }
  }

  const currentLabel = user ? (user.employee?.full_name ?? user.username) : "Chưa đăng nhập";

  return (
    <div ref={rootRef} className="relative mx-auto mb-4 w-full max-w-sm text-left">
      <button
        type="button"
        onClick={() => {
          setKeyword("");
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 px-3 py-2 text-xs hover:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <span className="shrink-0 font-semibold uppercase tracking-wide text-amber-700">Dev · đổi tài khoản</span>
        <span className="flex min-w-0 items-center text-slate-600">
          <span className="truncate">{currentLabel}</span>
          <span className="ml-1 text-slate-400">{open ? "▴" : "▾"}</span>
        </span>
      </button>

      {open && (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {!DEV_ADMIN_PASSWORD ? (
            <p className="px-3 py-4 text-sm text-slate-600">
              Đặt VITE_DEV_ADMIN_PASSWORD trong file .env bằng mật khẩu admin local, rồi chạy lại{" "}
              <span className="whitespace-nowrap font-medium">docker compose up -d</span>.
            </p>
          ) : (
            <>
              <div className="max-h-72 overflow-y-auto overscroll-contain py-1">
                {accounts.isLoading && <p className="px-3 py-3 text-sm text-slate-500">Đang tải danh sách...</p>}
                {accounts.isError && (
                  <p className="px-3 py-3 text-sm text-red-600">
                    {getErrorDetail(accounts.error) ?? "Không tải được danh sách tài khoản."}{" "}
                    <button type="button" onClick={() => accounts.refetch()} className="font-medium underline">
                      Thử lại
                    </button>
                  </p>
                )}
                {accounts.data && results.length === 0 && (
                  <p className="px-3 py-3 text-sm text-slate-500">Không có tài khoản nào khớp.</p>
                )}
                {results.map((acc) => {
                  const active = acc.id === user?.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={pendingId !== null}
                      onClick={() => switchTo(acc)}
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm focus:outline-none focus-visible:bg-brand-50 disabled:opacity-60 ${
                        active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{accountName(acc)}</span>
                        <span className="block truncate text-xs text-slate-500">{accountNote(acc)}</span>
                      </span>
                      <span className="shrink-0 text-xs">{pendingId === acc.id ? "Đang vào..." : active ? "Đang dùng" : ""}</span>
                    </button>
                  );
                })}
              </div>
              <div className="relative border-t border-slate-200 p-2">
                <Icon name="search" className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  autoFocus
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && keyword.trim() && results[0]) switchTo(results[0]);
                  }}
                  aria-label="Tìm tài khoản"
                  placeholder={accounts.data ? `Tìm trong ${accounts.data.length} tài khoản...` : "Tìm tài khoản..."}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
