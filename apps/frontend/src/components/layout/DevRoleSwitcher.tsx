import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { login } from "@/api/auth";
import { useAuthStore } from "@/store/authStore";

/**
 * TẠM THỜI - CHỈ ĐỂ TEST: dropdown chọn nhanh tài khoản test để đăng nhập.
 * Chỉ hiện khi chạy dev (import.meta.env.DEV), không có trong bản build production.
 * Danh sách phải khớp EMPLOYEES trong apps/backend/scripts/seed_test_data.py
 * (+ admin của scripts/seed.py).
 * Khi hoàn thiện app: xóa file này và dòng <DevRoleSwitcher /> trong PageShell.tsx.
 */
const TEST_PASSWORD = "Test@123";
/** Mật khẩu admin của máy dev này, đặt trong .env (repo công khai nên không ghi ở đây). Trống = không hiện Admin. */
const DEV_ADMIN_PASSWORD: string | undefined = import.meta.env.DEV ? import.meta.env.VITE_DEV_ADMIN_PASSWORD : undefined;

interface TestAccount {
  group: string;
  name: string;
  username: string;
  note?: string;
  password?: string;
}

/** Mỗi vai trò 1 tài khoản. Nhân viên -> Trưởng phòng -> Giám đốc là 1 chuỗi quản lý trực tiếp
 *  (lanvt -> ducpm -> hangvt) để đổi lần lượt test được trọn luồng duyệt nghỉ phép. */
const ACCOUNTS: TestAccount[] = [
  { group: "Nhân viên", name: "Vũ Thị Lan", username: "lanvt", note: "IT" },
  { group: "Trưởng phòng", name: "Phạm Minh Đức", username: "ducpm", note: "IT · quản lý Lan" },
  { group: "Giám đốc", name: "Vũ Thị Hằng", username: "hangvt", note: "Vận hành · quản lý Đức" },
  { group: "CEO", name: "Trương Minh Khải", username: "khaitm" },
  { group: "HR", name: "Trần Thị Bình", username: "binhtt" },
  ...(DEV_ADMIN_PASSWORD
    ? [{ group: "Admin", name: "System Admin", username: "admin", password: DEV_ADMIN_PASSWORD }]
    : []),
];

export function DevRoleSwitcher() {
  const queryClient = useQueryClient();
  const currentUsername = useAuthStore((state) => state.user?.username);
  const setAuth = useAuthStore((state) => state.setAuth);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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

  if (!import.meta.env.DEV) return null;

  const current = ACCOUNTS.find((a) => a.username === currentUsername);

  async function switchTo(account: TestAccount) {
    setPending(account.username);
    setError(null);
    try {
      const { token, user } = await login(account.username, account.password ?? TEST_PASSWORD);
      queryClient.clear();
      setAuth(token, user);
      setOpen(false);
    } catch {
      setError(`Không đăng nhập được ${account.username} - đã chạy scripts/seed_test_data.py chưa?`);
    } finally {
      setPending(null);
    }
  }

  return (
    <div ref={rootRef} className="relative mx-auto mb-4 w-full max-w-sm text-left">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 px-3 py-2 text-xs hover:bg-amber-50"
      >
        <span className="font-semibold uppercase tracking-wide text-amber-700">Dev · đổi tài khoản</span>
        <span className="truncate text-slate-600">
          {current ? `${current.group}: ${current.name}` : currentUsername ?? "Chưa đăng nhập"}
          <span className="ml-1 text-slate-400">{open ? "▴" : "▾"}</span>
        </span>
      </button>

      {open && (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {ACCOUNTS.map((acc) => {
            const active = acc.username === currentUsername;
            return (
              <button
                key={acc.username}
                type="button"
                disabled={pending !== null}
                onClick={() => switchTo(acc)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm disabled:opacity-60 ${
                  active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="w-24 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {acc.group}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{acc.name}</span>
                  <span className="block truncate text-xs text-slate-400">
                    {acc.username}
                    {acc.note && ` · ${acc.note}`}
                  </span>
                </span>
                <span className="shrink-0 text-xs">
                  {pending === acc.username ? "..." : active ? "Đang dùng" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {error && <p className="mt-1 text-center text-xs text-red-600">{error}</p>}
    </div>
  );
}
