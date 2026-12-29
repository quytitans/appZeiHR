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

/** 10 màu chọn cho nhóm nghiệp vụ, chỉ gồm màu LẠNH (user chốt, ngoại lệ của quy tắc màu thương hiệu). Khóa phải khớp GroupColor ở
 *  backend (documents/schemas.py). Viết đủ tên class để Tailwind nhận ra, đừng ghép chuỗi. */
export const GROUP_COLORS: Record<DocumentGroupColor, GroupColorStyle> = {
  brand: {
    label: "Xanh navy",
    solid: "bg-brand-700 text-white",
    card: "border-brand-200 bg-white hover:border-brand-400 focus-visible:ring-brand-500",
    action: "text-brand-700",
  },
  blue: {
    label: "Xanh dương",
    solid: "bg-blue-500 text-white",
    card: "border-blue-200 bg-blue-50 hover:border-blue-400 focus-visible:ring-blue-500",
    action: "text-blue-700",
  },
  sky: {
    label: "Xanh da trời",
    solid: "bg-sky-400 text-white",
    card: "border-sky-200 bg-sky-50 hover:border-sky-400 focus-visible:ring-sky-500",
    action: "text-sky-800",
  },
  cyan: {
    label: "Xanh lơ",
    solid: "bg-cyan-600 text-white",
    card: "border-cyan-200 bg-cyan-50 hover:border-cyan-400 focus-visible:ring-cyan-500",
    action: "text-cyan-800",
  },
  teal: {
    label: "Xanh ngọc",
    solid: "bg-teal-500 text-white",
    card: "border-teal-200 bg-teal-50 hover:border-teal-400 focus-visible:ring-teal-500",
    action: "text-teal-800",
  },
  emerald: {
    label: "Xanh ngọc lục bảo",
    solid: "bg-emerald-600 text-white",
    card: "border-emerald-200 bg-emerald-50 hover:border-emerald-400 focus-visible:ring-emerald-500",
    action: "text-emerald-800",
  },
  green: {
    label: "Xanh rêu",
    solid: "bg-green-800 text-white",
    card: "border-green-200 bg-green-50 hover:border-green-400 focus-visible:ring-green-500",
    action: "text-green-800",
  },
  indigo: {
    label: "Chàm",
    solid: "bg-indigo-500 text-white",
    card: "border-indigo-200 bg-indigo-50 hover:border-indigo-400 focus-visible:ring-indigo-500",
    action: "text-indigo-700",
  },
  violet: {
    label: "Tím",
    solid: "bg-violet-600 text-white",
    card: "border-violet-200 bg-violet-50 hover:border-violet-400 focus-visible:ring-violet-500",
    action: "text-violet-700",
  },
  slate: {
    label: "Xám xanh",
    solid: "bg-slate-500 text-white",
    card: "border-slate-200 bg-slate-50 hover:border-slate-400 focus-visible:ring-slate-500",
    action: "text-slate-700",
  },
};

export const GROUP_COLOR_KEYS = Object.keys(GROUP_COLORS) as DocumentGroupColor[];

/** Màu lạ (bản mới hơn thêm màu) thì về navy */
export const groupColor = (color: DocumentGroupColor): GroupColorStyle => GROUP_COLORS[color] ?? GROUP_COLORS.brand;
