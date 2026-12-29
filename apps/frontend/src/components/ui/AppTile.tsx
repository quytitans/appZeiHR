import { Link } from "react-router-dom";

import { Icon, type IconName } from "@/components/ui/Icon";

const TONE = {
  brand: "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100",
  amber: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  gold: "bg-gradient-to-br from-amber-200 to-amber-400 text-amber-950 ring-1 ring-inset ring-amber-500",
  solid: "bg-gradient-to-br from-brand-700 to-brand-900 text-white",
};

/**
 * Ô chức năng cỡ icon ứng dụng, dùng trên ĐIỆN THOẠI thay cho FeatureCard (từ sm trở lên dùng FeatureCard).
 * Chỉ để mở chức năng; thao tác phụ (phân quyền, sửa...) đặt trong ManageSheet, không chen vào ô.
 */
export function AppTile({
  icon,
  label,
  to,
  tone = "brand",
  iconClassName,
  badge,
  starred = false,
  step,
}: {
  icon: IconName;
  label: string;
  to: string;
  tone?: keyof typeof TONE;
  /** Màu riêng của ô icon, thay cho `tone` */
  iconClassName?: string;
  /** Số nhỏ ở góc icon (vd số tài liệu); bỏ trống hoặc 0 = không hiện */
  badge?: number;
  starred?: boolean;
  /** Số thứ tự bước (góc trái trên icon) khi các ô là các bước nối tiếp nhau */
  step?: number;
}) {
  return (
    <Link
      to={to}
      className="flex flex-col items-center gap-1.5 rounded-2xl px-0.5 py-1 text-center transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <span className={`relative flex h-14 w-14 items-center justify-center rounded-2xl ${iconClassName ?? TONE[tone]}`}>
        <Icon name={icon} className="h-7 w-7" />
        {step !== undefined && (
          <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-2xs font-bold text-white shadow ring-2 ring-white">
            {step}
          </span>
        )}
        {!!badge && (
          <span className="absolute -right-1.5 -top-1.5 min-w-[1.25rem] rounded-full bg-white px-1 text-center text-2xs font-semibold leading-5 text-brand-700 shadow ring-1 ring-brand-100">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
        {starred && (
          <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow">
            <Icon name="star" className="h-3 w-3 fill-current text-brand-500" />
          </span>
        )}
      </span>
      <span className="line-clamp-3 w-full break-words text-xs font-medium leading-tight text-slate-700">{label}</span>
    </Link>
  );
}
