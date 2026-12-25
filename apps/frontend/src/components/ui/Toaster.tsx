import { useEffect, useRef } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";
import { useToastStore, type ToastItem, type ToastTone } from "@/lib/toast";

const TONES: Record<ToastTone, { box: string; badge: string; icon: IconName }> = {
  success: { box: "bg-brand-800 text-white", badge: "bg-white text-brand-800", icon: "check" },
  error: { box: "bg-red-600 text-white", badge: "bg-white/25 text-white", icon: "close" },
  warning: { box: "bg-amber-500 text-white", badge: "bg-white text-amber-600", icon: "alert" },
};

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const timer = useRef<number>();
  const tone = TONES[item.tone];

  function start() {
    if (item.duration > 0) timer.current = window.setTimeout(() => dismiss(item.id), item.duration);
  }
  function stop() {
    window.clearTimeout(timer.current);
  }

  useEffect(() => {
    start();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      aria-live={item.tone === "error" ? "assertive" : "polite"}
      onMouseEnter={stop}
      onMouseLeave={start}
      className={`pointer-events-auto flex w-full max-w-lg animate-[popIn_160ms_ease-out] items-start gap-2.5 rounded-xl px-4 py-3 text-sm shadow-lg ${tone.box}`}
    >
      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${tone.badge}`}>
        <Icon name={tone.icon} className="h-3 w-3" />
      </span>
      <span className="min-w-0 flex-1 break-words">{item.text}</span>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Đóng thông báo"
        className="-mr-1 ml-1 rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white"
      >
        <Icon name="close" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/**
 * Vùng hiển thị thông báo nổi của toàn app - gắn 1 lần ở main.tsx. Gọi thông báo bằng
 * `toast.success / error / warning` trong "@/lib/toast", không render component này ở trang.
 * z-[70]: nằm trên Modal (z-50) và ConfirmDialog (z-60).
 */
export function Toaster() {
  const items = useToastStore((s) => s.items);
  if (items.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[70] flex flex-col items-center gap-2 px-4">
      {items.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
