import { Link, NavLink, useNavigate } from "react-router-dom";

import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { useMe } from "@/hooks/useMe";
import { useAuthStore } from "@/store/authStore";
import { ROLE_LABELS } from "@/types/auth";

export function Header() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const displayName = me?.employee?.full_name || (me?.username ?? user?.username ?? "");

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-3" aria-label="HKMedi One - Trang chủ">
          <BrandLogo className="h-9 w-auto" />
          <span className="h-8 w-px bg-slate-200" aria-hidden="true" />
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-wide text-brand-700">One</p>
            <p className="text-xs text-slate-500">Nền tảng nội bộ</p>
          </div>
        </Link>

        {user ? (
          <div className="flex items-center gap-2 sm:gap-3">
            <NavLink
              to="/me"
              title="Thông tin cá nhân"
              className={({ isActive }) =>
                `group flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-1 transition-colors hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:pr-3 ${
                  isActive ? "bg-brand-50" : ""
                }`
              }
            >
              <EmployeeAvatar
                fullName={displayName}
                sizeRem={2.25}
                employeeId={me?.employee ? "me" : undefined}
                avatarVersion={me?.employee?.avatar_version}
              />
              <span className="hidden text-left leading-tight sm:block">
                <span className="block max-w-[12rem] truncate text-sm font-medium text-slate-900 group-hover:text-brand-700">
                  {displayName}
                </span>
                <span className="block text-xs text-brand-700">
                  {ROLE_LABELS[user.role]} · Thông tin cá nhân
                </span>
              </span>
            </NavLink>
            <Button
              variant="secondary"
              onClick={() => {
                logout();
                navigate("/");
              }}
            >
              Đăng xuất
            </Button>
          </div>
        ) : (
          <Button onClick={() => navigate("/login")}>Đăng nhập</Button>
        )}
      </div>
    </header>
  );
}
