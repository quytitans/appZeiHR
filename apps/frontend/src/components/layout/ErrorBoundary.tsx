import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { reportError } from "@/lib/errorReporter";

/** Giao diện bị lỗi khi vẽ: hiện câu báo thay cho trang trắng và ghi vào Nhật ký lỗi. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-50 px-4 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <Icon name="alert" className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-xl font-bold text-slate-900">Trang gặp lỗi hiển thị</h1>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          Lỗi được gửi tới Nhật ký lỗi nếu còn kết nối. Vui lòng tải lại trang, nếu vẫn lỗi thì báo quản trị viên.
        </p>
        <p className="mt-3 max-w-md break-words rounded-lg bg-white px-3 py-2 text-xs text-slate-500">
          {this.state.error.message}
        </p>
        <div className="mt-6 flex gap-2">
          <Button variant="secondary" onClick={() => window.location.assign("/")}>
            Về trang chủ
          </Button>
          <Button onClick={() => window.location.reload()}>
            <Icon name="refresh" className="h-4 w-4" />
            Tải lại trang
          </Button>
        </div>
      </div>
    );
  }
}
