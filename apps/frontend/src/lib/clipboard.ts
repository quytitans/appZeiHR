/**
 * Chép chữ vào clipboard. navigator.clipboard chỉ có trên https/localhost; truy cập qua IP nội bộ
 * (http://192.168...) thì dùng cách cũ qua textarea ẩn.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      // writeText có thể treo (trình duyệt chờ cấp quyền clipboard) -> quá 1,5s thì dùng cách cũ
      const ok = await Promise.race([
        navigator.clipboard.writeText(text).then(() => true),
        new Promise<false>((resolve) => window.setTimeout(() => resolve(false), 1500)),
      ]);
      if (ok) return true;
    }
  } catch {
    // rơi xuống cách cũ
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  // Trong popup (Modal giữ focus) phải gắn textarea vào chính popup, nếu không select() bị cướp focus
  const host = document.activeElement?.closest("[role=dialog]") ?? document.body;
  const previousFocus = document.activeElement as HTMLElement | null;
  host.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    return document.execCommand("copy");
  } finally {
    textarea.remove();
    previousFocus?.focus();
  }
}
