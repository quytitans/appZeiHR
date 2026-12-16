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
}

export function FeatureCard({
  icon,
  title,
  description,
  to,
  actionLabel = "Truy cập",
  favorite,
  footerAction,
}: FeatureCardProps) {
  return (
    <div className="relative h-full">
      <Link
        to={to}
        className="group flex h-full flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 group-hover:bg-brand-100">
          <Icon name={icon} className="h-6 w-6" />
        </span>
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <p className="text-sm leading-relaxed text-slate-500">{description}</p>
        </div>
        <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-brand-700">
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
              favorite.active ? "text-brand-500" : "text-slate-300 hover:text-brand-500"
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

      {footerAction && <div className="absolute bottom-5 right-5">{footerAction}</div>}
    </div>
  );
}
