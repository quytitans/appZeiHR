/**
 * Bộ lọc ngày của Đào tạo nội bộ (bảng Kỳ, bảng Đề, Kết quả đánh giá): user chốt MẶC ĐỊNH = THÁNG HIỆN TẠI.
 * Trên URL: không có tham số = tháng này; người dùng bỏ trống ô ngày = ghi ALL (không giới hạn), để tải lại trang
 * không tự nhảy về tháng này.
 */
export const ALL_DATES = "all";

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Ngày đầu / cuối tháng hiện tại theo giờ máy người dùng, dạng yyyy-mm-dd */
export function currentMonth(): { from: string; to: string } {
  const now = new Date();
  return {
    from: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

/** 01/01 - 31/12 năm hiện tại: mặc định của Kết quả đánh giá khi xem theo nhân sự (user chốt) */
export function currentYear(): { from: string; to: string } {
  const year = new Date().getFullYear();
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** Đọc 1 mốc ngày từ URL: null = mặc định (tháng này), ALL / sai định dạng = không giới hạn ("") */
export function readDateParam(raw: string | null, fallback: string): string {
  if (raw === null) return fallback;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
}

/** Giá trị ghi lên URL khi người dùng đổi ô ngày: bỏ trống -> ALL */
export const dateParamValue = (value: string) => value || ALL_DATES;

/** Đang lọc đúng tháng hiện tại? (để ẩn nút "Tháng này") */
export function isCurrentMonth(from: string, to: string): boolean {
  const month = currentMonth();
  return from === month.from && to === month.to;
}

/** Mốc UTC từ API (có thể thiếu đuôi múi giờ) -> Date */
const parseUtc = (value: string) => new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);

/** Mốc UTC từ API -> ngày theo giờ máy người dùng, yyyy-mm-dd (so được với ô lọc ngày) */
export const localDay = (value: string) => iso(parseUtc(value));

/** Mốc UTC từ API -> "31/12/2026" */
export const formatDay = (value: string) => parseUtc(value).toLocaleDateString("vi-VN");

const dmy = (value: string) => value.split("-").reverse().join("/");

/** "tháng 12/2026" | "năm 2026" | "01/12/2026 - 15/12/2026" | "từ 01/12/2026" | "đến 31/12/2026" | "" (không lọc ngày) */
export function rangeText(from: string, to: string): string {
  if (from && to && isCurrentMonth(from, to)) return `tháng ${dmy(from).slice(3)}`;
  const year = from.slice(0, 4);
  if (from === `${year}-01-01` && to === `${year}-12-31`) return `năm ${year}`;
  if (from && to) return `${dmy(from)} - ${dmy(to)}`;
  if (from) return `từ ${dmy(from)}`;
  if (to) return `đến ${dmy(to)}`;
  return "";
}
