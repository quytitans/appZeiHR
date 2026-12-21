/** API trả giờ UTC không kèm múi giờ -> gắn "Z" để trình duyệt đổi sang giờ địa phương. */
export function formatDateTime(value: string): string {
  const d = new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);
  return `${d.toLocaleDateString("vi-VN")} ${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
}
