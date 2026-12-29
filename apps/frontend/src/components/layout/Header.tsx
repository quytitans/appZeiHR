import { Link, NavLink, useNavigate } from "react-router-dom";

import { ViewAsBar, ViewAsButton } from "@/components/layout/ViewAs";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { useMe } from "@/hooks/useMe";
import { getViewAs } from "@/lib/viewAs";
import { useAuthStore } from "@/store/authStore";
import { ROLE_LABELS } from "@/types/auth";

export function Header() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const viewing = !!getViewAs();
  // Chức danh trong hồ sơ nhân sự; chưa có (tài khoản hệ thống, hồ sơ thiếu chức danh) thì hiện vai trò
  const jobTitle = me?.employee?.position_title || (me ? ROLE_LABELS[me.role] : "");
  const displayName = me?.employee?.full_name || (me?.username ?? user?.username ?? "");

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <ViewAsBar />
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:h-16 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-3" aria-label="HKMedi One - Trang chủ">
          <BrandLogo className="h-8 w-auto sm:h-9" />
          <span className="hidden h-8 w-px bg-slate-200 lg:block" aria-hidden="true" />
          <div className="hidden whitespace-nowrap leading-tight lg:block">
            <p className="text-sm font-bold tracking-wide text-brand-700">One</p>
            <p className="text-xs text-slate-500">Nền tảng nội bộ</p>
          </div>
        </Link>

        {user ? (
          <div className="flex items-center gap-2 sm:gap-3">
            <NavLink
              to="/me"
              title={viewing ? "View By không mở thông tin cá nhân" : "Thông tin cá nhân"}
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
                <span className="flex max-w-[12rem] whitespace-nowrap md:max-w-[16rem] lg:max-w-[20rem] text-xs text-brand-700">
                  <span className="truncate" title={jobTitle}>
                    {jobTitle}
                  </span>
                  {!viewing && <span className="hidden shrink-0 whitespace-pre lg:inline"> · Thông tin cá nhân</span>}
                </span>
              </span>
            </NavLink>
            <ViewAsButton />
            {/* Điện thoại: nút Đăng xuất nằm cuối trang Thông tin cá nhân (bấm ảnh đại diện) */}
            {/* View By: chỉ có Thoát trên dải báo, tránh bấm nhầm Đăng xuất (đăng xuất chính admin) */}
            {!viewing && (
              <Button
                variant="secondary"
                className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
                onClick={() => {
                  logout();
                  navigate("/");
                }}
              >
                Đăng xuất
              </Button>
            )}
          </div>
        ) : (
          <Button onClick={() => navigate("/login")}>Đăng nhập</Button>
        )}
      </div>
    </header>
  );
}
