import { useCallback, useEffect, useState, type RefObject } from "react";

/**
 * Bật/tắt toàn màn hình cho 1 phần tử. Dùng chế độ toàn màn hình của trình duyệt; nếu trình duyệt
 * từ chối (chính sách công ty, trang nhúng trong iframe...) thì phóng phần tử phủ kín cửa sổ thay thế.
 * Esc để thoát ở cả 2 chế độ. Component nên thêm class phủ kín (vd fixed inset-0) khi isFullscreen.
 */
export function useFullscreen(ref: RefObject<HTMLElement>) {
  const [native, setNative] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const sync = () => setNative(!!ref.current && document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [ref]);

  // Chế độ phủ cửa sổ: Esc chỉ thu nhỏ lại, không lan ra (vd không đóng luôn cửa sổ xem trước)
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [expanded]);

  const toggle = useCallback(async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    try {
      if (!document.fullscreenEnabled || !ref.current) throw new Error("unsupported");
      await ref.current.requestFullscreen();
    } catch {
      setExpanded(true);
    }
  }, [expanded, ref]);

  return { isFullscreen: native || expanded, toggle };
}
