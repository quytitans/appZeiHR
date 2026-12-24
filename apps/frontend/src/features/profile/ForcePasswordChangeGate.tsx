import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { BrandLogo } from "@/components/ui/BrandLogo";
import { Icon } from "@/components/ui/Icon";
import { ChangePasswordForm } from "@/features/profile/ChangePasswordForm";
import { useMe } from "@/hooks/useMe";
import { useAuthStore } from "@/store/authStore";

/**
 * Tài khoản còn dùng mật khẩu mặc định (cờ must_change_password) thì thay toàn bộ app bằng màn
 * đổi mật khẩu cho tới khi đổi xong. Backend cũng chặn mọi API khác (403 PASSWORD_CHANGE_REQUIRED),
 * nên đây không chỉ là che giao diện.
 */
export function ForcePasswordChangeGate({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const mustChange = me ? me.must_change_password : !!user?.must_change_password;
  if (!user || !mustChange) return <>{children}</>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-50 px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <BrandLogo className="h-9" />
        <div className="mt-6 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Icon name="lock" className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Đổi mật khẩu để tiếp tục</h1>
            <p className="mt-1 text-sm text-slate-500">
              Tài khoản <span className="font-medium text-slate-700">{me?.username ?? user.username}</span> đang dùng mật khẩu mặc định.
              Vì an toàn, bạn cần đặt mật khẩu mới trước khi sử dụng hệ thống.
            </p>
          </div>
        </div>
        <div className="mt-6">
          <ChangePasswordForm
            submitLabel="Đổi mật khẩu và tiếp tục"
            onSuccess={() => queryClient.invalidateQueries()}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            logout();
            queryClient.clear();
          }}
          className="mt-5 text-sm font-medium text-slate-500 hover:text-brand-700"
        >
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
