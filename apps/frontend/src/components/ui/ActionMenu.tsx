import { useState, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

export interface ActionItem {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

/**
 * Nút "⋯" gom các thao tác phụ trên ĐIỆN THOẠI, bấm mở bảng chọn từ đáy màn hình. Phần tử false / null được bỏ
 * qua nên viết được `isAdmin && {...}`; không còn mục nào thì không hiện nút.
 */
export function ActionMenu({
  title,
  description,
  items,
  variant = "plain",
  className = "",
}: {
  title: string;
  description?: ReactNode;
  items: (ActionItem | false | null | undefined)[];
  /** outline: đứng cạnh nút chính ở đầu trang; plain: cuối 1 dòng danh sách */
  variant?: "plain" | "outline";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const visible = items.filter((item): item is ActionItem => Boolean(item));
  if (visible.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Thao tác khác: ${title}`}
        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
          variant === "outline"
            ? "border border-brand-200 bg-white text-brand-700 active:bg-brand-50"
            : "text-slate-500 active:bg-slate-100"
        } ${className}`}
      >
        <Icon name="more" className="h-5 w-5" />
      </button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          {description && <div className="mb-2 text-sm text-slate-500">{description}</div>}
          <ul className="-mx-2">
            {visible.map((item) => (
              <li key={item.label}>
                <button
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`flex min-h-[3rem] w-full items-center gap-3 rounded-xl px-2 text-left text-[15px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 ${
                    item.danger ? "text-red-600 active:bg-red-50" : "text-slate-800 active:bg-brand-50"
                  }`}
                >
                  <Icon name={item.icon} className={`h-5 w-5 ${item.danger ? "" : "text-brand-700"}`} />
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}
