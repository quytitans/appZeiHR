import { useEffect } from "react";
import { createPortal } from "react-dom";

import { Icon, type IconName } from "@/components/ui/Icon";

interface BlockingLoaderProps {
  title: string;
  message: string;
  icon?: IconName;
  progress?: { done: number; total: number };
  /** Đơn vị đếm hiển thị dưới thanh tiến trình */
  unit?: string;
}

/**
 * Lớp phủ toàn màn hình cho thao tác không được bỏ dở (vd upload): chặn chuột + bàn phím, chặn nút
 * Back, và trình duyệt hỏi lại khi người dùng đóng/tải lại trang.
 */
export function BlockingLoader({ title, message, icon = "upload", progress, unit = "tài liệu" }: BlockingLoaderProps) {
  useEffect(() => {
    const blockKeys = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const confirmLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // Thêm 1 mục lịch sử trùng trang hiện tại: bấm Back chỉ lùi về chính trang này, rồi thêm lại
    const holdPage = () => window.history.pushState(window.history.state, "", window.location.href);

    (document.activeElement as HTMLElement | null)?.blur();
    holdPage();
    window.addEventListener("keydown", blockKeys, true);
    window.addEventListener("beforeunload", confirmLeave);
    window.addEventListener("popstate", holdPage);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", blockKeys, true);
      window.removeEventListener("beforeunload", confirmLeave);
      window.removeEventListener("popstate", holdPage);
      document.body.style.overflow = "";
    };
  }, []);

  const percent = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] flex animate-[fadeIn_150ms_ease-out] items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white px-6 py-8 text-center shadow-2xl">
        {/* 2 vòng xoáy ngược chiều quanh icon */}
        <div className="relative mx-auto h-24 w-24">
          <span className="absolute inset-0 rounded-full border-4 border-brand-100" />
          <span className="absolute inset-0 animate-[spin_1.1s_linear_infinite] rounded-full border-4 border-transparent border-r-brand-300 border-t-brand-700" />
          <span className="absolute inset-3 animate-[spin_1.6s_linear_infinite_reverse] rounded-full border-4 border-transparent border-b-brand-500 border-l-brand-200" />
          <span className="absolute inset-0 flex items-center justify-center text-brand-700">
            <Icon name={icon} className="h-7 w-7 animate-pulse" />
          </span>
        </div>

        <p className="mt-6 text-base font-semibold text-slate-900">{title}</p>
        <p className="mt-1 text-sm text-slate-500">{message}</p>

        {progress && (
          <div className="mt-5" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-brand-100">
              <div
                className="h-full rounded-full bg-brand-700 transition-[width] duration-500"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-2 text-sm font-medium text-brand-700">
              {progress.done}/{progress.total} {unit}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
