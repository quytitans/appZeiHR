import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { login } from "@/api/auth";
import { apiClient } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { useAuthStore } from "@/store/authStore";

function describeLoginError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    if (err.response) {
      const detail = (err.response.data as { detail?: string } | undefined)?.detail;
      return `Lỗi ${err.response.status}: ${detail ?? "Đăng nhập thất bại."}`;
    }
    return `Không gọi được API backend tại ${apiClient.defaults.baseURL} (mạng/CORS chặn hoặc backend chưa chạy). Chi tiết: ${err.message}`;
  }
  return "Đăng nhập thất bại. Vui lòng thử lại.";
}

export function LoginPage() {
  const navigate = useNavigate();
  // Trang gửi người dùng tới đăng nhập (vd link chia sẻ tài liệu); chỉ nhận đường dẫn nội bộ
  const from: unknown = useLocation().state?.from;
  const returnTo = typeof from === "string" && from.startsWith("/") && !from.startsWith("//") ? from : "/";
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { token, user } = await login(username, password);
      queryClient.clear(); // bỏ dữ liệu đã cache của tài khoản trước
      setAuth(token, user);
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(describeLoginError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-brand-700 px-4">
      {/* Nền navy thương hiệu + vệt sáng mờ (giống mặt nền bộ nhận diện) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-brand-400/30 blur-3xl" />
      </div>
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl shadow-brand-950/30">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandLogo className="h-14 w-auto" />
          <h1 className="mt-6 text-lg font-semibold text-slate-900">Đăng nhập HKMedi One v1.0</h1>
          <p className="mt-1 text-sm text-slate-500">Nền tảng vận hành nội bộ doanh nghiệp</p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="username">
              Tài khoản
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="vd tambt"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="password">
              Mật khẩu
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </Button>
        </form>

        {/* Chỉ hiện khi chạy dev - không in mật khẩu mặc định ra bản production */}
        {import.meta.env.DEV && (
          <p className="mt-6 text-center text-xs text-slate-400">Tài khoản mặc định: admin / Admin@123</p>
        )}
        <p className="mt-1 text-center text-[11px] text-slate-300">
          API: {apiClient.defaults.baseURL}
        </p>
      </div>
    </div>
  );
}
