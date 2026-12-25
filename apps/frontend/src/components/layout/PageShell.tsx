import type { ReactNode } from "react";

import { DevRoleSwitcher } from "@/components/layout/DevRoleSwitcher";
import { EnvBanner } from "@/components/layout/EnvBanner";
import { Header } from "@/components/layout/Header";

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-brand-50">
      <EnvBanner />
      <Header />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 text-center sm:py-6 text-xs text-slate-400">
        {/* TẠM THỜI - xóa khi hoàn thiện app, xem DevRoleSwitcher.tsx */}
        <DevRoleSwitcher />
        HKMedi One v1.0 &middot; Nội bộ doanh nghiệp
      </footer>
    </div>
  );
}
