import { Link } from "react-router-dom";

import { DevRoleSwitcher } from "@/components/layout/DevRoleSwitcher";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { MODULES } from "@/config/modules";
import { useVisibleModules } from "@/hooks/useVisibleModules";
import { useAuthStore } from "@/store/authStore";

const linkClass =
  "inline-flex items-center rounded py-1 text-sm text-slate-600 hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500";

const QUICK_LINKS: { to: string; icon: IconName; label: string }[] = [
  { to: "/", icon: "home", label: "Trang chủ" },
  { to: "/me", icon: "personnel", label: "Cá nhân" },
  { to: "/dev-requests", icon: "lightbulb", label: "Góp ý, báo lỗi" },
];

/** Chân trang. Điện thoại: logo + 3 lối tắt vừa ngón tay, không lặp danh sách chức năng của trang chủ.
 *  Từ md: thêm cột chức năng (đúng quyền của người đang xem). */
export function Footer() {
  const user = useAuthStore((state) => state.user);
  const { visible } = useVisibleModules();
  const modules = MODULES.filter((m) => visible?.has(m.key));
  const quickLinks = QUICK_LINKS.filter((l) => l.to !== "/dev-requests" || visible?.has("dev-requests"));
  // Phần Hỗ trợ đã có "Góp ý, báo lỗi"
  const mainModules = modules.filter((m) => m.key !== "dev-requests");

  return (
    <footer className="mt-4 border-t border-slate-200 bg-white">
      {/* TẠM THỜI - xóa khi hoàn thiện app, xem DevRoleSwitcher.tsx */}
      {import.meta.env.DEV && (
        <div className="px-4 pt-4">
          <DevRoleSwitcher />
        </div>
      )}

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center gap-4 py-5 md:flex-row md:items-start md:justify-between md:gap-12 md:py-8">
          <div className="text-center md:text-left">
            <BrandLogo className="mx-auto h-8 w-auto md:mx-0 md:h-9" />
            <p className="mt-2 text-sm text-slate-500">Nền tảng nội bộ của HKMedi</p>
          </div>

          {user && (
            <nav aria-label="Lối tắt" className="w-full max-w-sm md:hidden">
              <ul className="grid auto-cols-fr grid-flow-col gap-2">
                {quickLinks.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="flex min-h-[3.5rem] flex-col items-center justify-center gap-1 rounded-xl bg-brand-50 px-1 py-2 text-xs font-medium text-brand-700 active:bg-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      <Icon name={link.icon} className="h-5 w-5" />
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {user && (
            <div className="hidden gap-16 md:flex">
              {mainModules.length > 0 && (
                <nav aria-labelledby="footer-modules">
                  <h2 id="footer-modules" className="text-sm font-semibold text-slate-900">
                    Chức năng
                  </h2>
                  <ul className="mt-2 grid grid-cols-2 gap-x-10">
                    {mainModules.map((m) => (
                      <li key={m.key}>
                        <Link to={m.path} className={linkClass}>
                          {m.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              <nav aria-labelledby="footer-support">
                <h2 id="footer-support" className="text-sm font-semibold text-slate-900">
                  Hỗ trợ
                </h2>
                <ul className="mt-2">
                  {quickLinks.slice(1).map((link) => (
                    <li key={link.to}>
                      <Link to={link.to} className={linkClass}>
                        {link.to === "/me" ? "Thông tin cá nhân" : link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          )}
        </div>
      </div>

      <div className="bg-brand-700 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 text-xs text-brand-100">
        <p className="mx-auto flex max-w-7xl items-center justify-center gap-x-3 sm:px-2 md:justify-between lg:px-4">
          <span>© {new Date().getFullYear()} HKMedi</span>
          <span aria-hidden="true" className="md:hidden">
            ·
          </span>
          <span>HKMedi One v1.0</span>
        </p>
      </div>
    </footer>
  );
}
