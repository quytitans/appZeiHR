import { useEffect, useState } from "react";

/**
 * Địa chỉ tạm (object URL) để hiển thị 1 Blob; tự hủy khi đổi blob / đóng component.
 * Tạo và hủy phải nằm trong CÙNG 1 effect: tạo bằng useMemo rồi hủy trong effect thì khi effect chạy lại
 * (React StrictMode, blob có sẵn trong cache) địa chỉ đã bị hủy mà không được tạo lại -> ảnh vỡ.
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
