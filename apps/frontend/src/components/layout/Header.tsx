import { Link, useNavigate } from "react-router-dom";

import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { useAuthStore } from "@/store/authStore";
import { ROLE_LABELS } from "@/types/auth";

export function Header() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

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
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-900">{user.email}</p>
              <p className="text-xs text-brand-700">{ROLE_LABELS[user.role]}</p>
            </div>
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
