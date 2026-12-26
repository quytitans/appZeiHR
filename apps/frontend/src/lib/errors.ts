interface FieldError {
  loc?: (string | number)[];
  msg?: string;
  type?: string;
}

/**
 * Câu lỗi để hiện cho người dùng, lấy từ phản hồi của backend. null = không có phản hồi (rớt mạng) hoặc
 * không có nội dung -> nơi gọi tự đặt câu mặc định.
 */
export function getErrorDetail(err: unknown): string | null {
  const detail = (err as { response?: { data?: { detail?: unknown } } } | null | undefined)?.response?.data?.detail;
  if (typeof detail === "string") return detail || null;
  // 422 của FastAPI: danh sách trường sai
  if (Array.isArray(detail) && detail.length) {
    // Câu báo lỗi viết sẵn cho người dùng (trường bắt buộc của hồ sơ nhân sự) -> hiện nguyên câu
    const messages = (detail as FieldError[]).filter(({ type }) => type === "employee_field").map(({ msg }) => msg);
    if (messages.length) return messages.join("; ");
    const fields = (detail as FieldError[])
      .slice(0, 3)
      .map(({ loc, msg }) => [loc?.slice(1).join("."), msg].filter(Boolean).join(": "));
    return `Dữ liệu không hợp lệ - ${fields.join("; ")}`;
  }
  return null;
}
