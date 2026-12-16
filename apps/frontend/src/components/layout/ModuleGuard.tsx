import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { PageShell } from "@/components/layout/PageShell";
import { Icon } from "@/components/ui/Icon";
import { useVisibleModules } from "@/hooks/useVisibleModules";

/**
 * Chặn truy cập trực tiếp (gõ URL) vào chức năng chính người dùng không được phân quyền.
 * Hiển thị "Không tìm thấy" thay vì "Không có quyền" để không lộ chức năng bị giới hạn
 * (mẫu phân quyền ở CLAUDE.md). Backend cũng chặn API tương ứng (app/common/access.py).
 */
export function ModuleGuard({ moduleKey, children }: { moduleKey: string; children: ReactNode }) {
  const { visible, isLoading, isLoggedIn } = useVisibleModules();

  if (!isLoggedIn) return <>{children}</>;
  if (isLoading || !visible) {
    return (
      <PageShell>
        <div className="flex justify-center py-24">
          <Icon name="spinner" className="h-6 w-6 animate-spin text-brand-500" />
        </div>
      </PageShell>
    );
  }
  if (visible.has(moduleKey)) return <>{children}</>;

  return (
    <PageShell>
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          <Icon name="search" className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-xl font-bold text-slate-900">Không tìm thấy chức năng</h1>
        <p className="mt-2 text-sm text-slate-500">Chức năng này không tồn tại hoặc bạn chưa được cấp quyền truy cập.</p>
        <Link to="/" className="mt-6 text-sm font-medium text-brand-700 hover:underline">
          ← Quay lại trang chủ
        </Link>
      </div>
    </PageShell>
  );
}
