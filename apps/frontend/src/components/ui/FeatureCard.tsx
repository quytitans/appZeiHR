import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Icon, type IconName } from "@/components/ui/Icon";

interface FeatureCardProps {
  icon: IconName;
  title: string;
  description: string;
  to: string;
  /** Chữ ở chân thẻ, mặc định "Truy cập" */
  actionLabel?: string;
  /** Truyền vào thì hiện nút sao yêu thích ở góc phải trên thẻ */
  favorite?: {
    active: boolean;
    onToggle: () => void;
  };
  /** Nút phụ ở góc phải dưới thẻ (vd "Phân quyền"), nằm ngoài vùng link của thẻ */
  footerAction?: ReactNode;
  /** Nút phụ ở góc phải trên thẻ (vd Sửa/Xóa) - không dùng cùng `favorite` */
  headerAction?: ReactNode;
  /** amber: thẻ đặc biệt cần phân biệt với các thẻ thường (vd nhóm Lưu trữ);
   *  solid: nền navy thương hiệu, chữ trắng - thẻ cần nổi bật (vd Gửi yêu cầu phát triển) */
  tone?: "brand" | "amber" | "solid";
  /** Số thứ tự khi các thẻ là các bước nối tiếp nhau (hiện nhãn "Bước N" cạnh icon) */
  step?: number;
}

const TONE = {
  brand: {
    card: "border-slate-200 bg-white hover:border-brand-300 focus-visible:ring-brand-500",
    icon: "bg-brand-50 text-brand-700 group-hover:bg-brand-100",
    action: "text-brand-700",
  },
  amber: {
    card: "border-amber-300 bg-amber-50 hover:border-amber-400 focus-visible:ring-amber-500",
    icon: "bg-amber-100 text-amber-700 group-hover:bg-amber-200",
    action: "text-amber-800",
  },
  solid: {
    card: "border-brand-700 bg-gradient-to-br from-brand-700 to-brand-900 hover:border-brand-500 focus-visible:ring-brand-300",
    icon: "bg-white/15 text-white ring-1 ring-inset ring-white/25 group-hover:bg-white/25",
    action: "text-white",
  },
};

export function FeatureCard({
  icon,
  title,
  description,
  to,
  actionLabel = "Truy cập",
  favorite,
  footerAction,
  headerAction,
  tone = "brand",
  step,
}: FeatureCardProps) {
  const styles = TONE[tone];
  return (
    <div className="relative h-full">
      <Link
        to={to}
        className={`group flex h-full flex-col gap-4 rounded-2xl border p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 ${styles.card}`}
      >
        <div className="flex items-start justify-between gap-3">
          <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${styles.icon}`}>
            <Icon name={icon} className="h-6 w-6" />
          </span>
          {step !== undefined && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-1 pl-1 pr-3 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">
                {step}
              </span>
              Bước {step}
            </span>
          )}
        </div>
        <div className="space-y-1.5">
          <h3 className={`text-base font-semibold ${tone === "solid" ? "text-white" : "text-slate-900"}`}>{title}</h3>
          <p className={`text-sm leading-relaxed ${tone === "solid" ? "text-brand-100" : "text-slate-500"}`}>{description}</p>
        </div>
        <span className={`mt-auto inline-flex items-center gap-1.5 text-sm font-medium ${styles.action}`}>
          {actionLabel}
          <Icon name="arrow-right" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>

      {/* Nút nằm ngoài <Link> (không lồng phần tử tương tác vào thẻ <a>) */}
      {favorite && (
        <div className="group/star absolute right-4 top-4">
          <button
            type="button"
            onClick={favorite.onToggle}
            aria-pressed={favorite.active}
            aria-label={favorite.active ? "Bỏ yêu thích" : "Yêu thích"}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              tone === "solid"
                ? favorite.active
                  ? "text-white hover:bg-white/10"
                  : "text-white/50 hover:bg-white/10 hover:text-white"
                : favorite.active
                  ? "text-brand-500"
                  : "text-slate-300 hover:text-brand-500"
            }`}
          >
            <Icon name="star" className={`h-5 w-5 ${favorite.active ? "fill-current" : ""}`} />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute right-0 top-full z-10 mt-1 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow transition-opacity group-hover/star:opacity-100 group-focus-within/star:opacity-100"
          >
            {favorite.active ? "Bỏ yêu thích" : "Yêu thích"}
          </span>
        </div>
      )}

      {headerAction && <div className="absolute right-4 top-4">{headerAction}</div>}
      {footerAction && <div className="absolute bottom-5 right-5">{footerAction}</div>}
    </div>
  );
}
