import type { DocumentGroupColor } from "@/types/documents";

export interface GroupColorStyle {
  label: string;
  /** Ô màu đặc + màu icon: dùng cho ô chọn màu, icon trên thẻ, ô icon ở điện thoại */
  solid: string;
  /** Nền + viền thẻ trên máy tính */
  card: string;
  /** Chữ "n tài liệu" ở chân thẻ */
  action: string;
}

/** 10 màu chọn cho nhóm nghiệp vụ (user chốt, ngoại lệ của quy tắc màu thương hiệu). Khóa phải khớp GroupColor ở
 *  backend (documents/schemas.py). Viết đủ tên class để Tailwind nhận ra, đừng ghép chuỗi. */
export const GROUP_COLORS: Record<DocumentGroupColor, GroupColorStyle> = {
  brand: {
    label: "Xanh navy",
    solid: "bg-brand-700 text-white",
    card: "border-slate-200 bg-white hover:border-brand-300 focus-visible:ring-brand-500",
    action: "text-brand-700",
  },
  sky: {
    label: "Xanh da trời",
    solid: "bg-sky-500 text-white",
    card: "border-sky-200 bg-sky-50 hover:border-sky-400 focus-visible:ring-sky-500",
    action: "text-sky-800",
  },
  teal: {
    label: "Xanh ngọc",
    solid: "bg-teal-600 text-white",
    card: "border-teal-200 bg-teal-50 hover:border-teal-400 focus-visible:ring-teal-500",
    action: "text-teal-800",
  },
  emerald: {
    label: "Xanh lá",
    solid: "bg-emerald-600 text-white",
    card: "border-emerald-200 bg-emerald-50 hover:border-emerald-400 focus-visible:ring-emerald-500",
    action: "text-emerald-800",
  },
  yellow: {
    label: "Vàng",
    solid: "bg-yellow-400 text-yellow-950",
    card: "border-yellow-200 bg-yellow-50 hover:border-yellow-400 focus-visible:ring-yellow-500",
    action: "text-yellow-800",
  },
  orange: {
    label: "Cam",
    solid: "bg-orange-500 text-white",
    card: "border-orange-200 bg-orange-50 hover:border-orange-400 focus-visible:ring-orange-500",
    action: "text-orange-800",
  },
  red: {
    label: "Đỏ",
    solid: "bg-red-600 text-white",
    card: "border-red-200 bg-red-50 hover:border-red-400 focus-visible:ring-red-500",
    action: "text-red-700",
  },
  pink: {
    label: "Hồng",
    solid: "bg-pink-500 text-white",
    card: "border-pink-200 bg-pink-50 hover:border-pink-400 focus-visible:ring-pink-500",
    action: "text-pink-700",
  },
  violet: {
    label: "Tím",
    solid: "bg-violet-600 text-white",
    card: "border-violet-200 bg-violet-50 hover:border-violet-400 focus-visible:ring-violet-500",
    action: "text-violet-700",
  },
  slate: {
    label: "Xám",
    solid: "bg-slate-500 text-white",
    card: "border-slate-200 bg-slate-50 hover:border-slate-400 focus-visible:ring-slate-500",
    action: "text-slate-700",
  },
};

export const GROUP_COLOR_KEYS = Object.keys(GROUP_COLORS) as DocumentGroupColor[];

/** Màu lạ (bản mới hơn thêm màu) thì về navy */
export const groupColor = (color: DocumentGroupColor): GroupColorStyle => GROUP_COLORS[color] ?? GROUP_COLORS.brand;
