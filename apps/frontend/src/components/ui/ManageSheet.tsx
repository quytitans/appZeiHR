import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

export interface ManageRow {
  key: string | number;
  icon: IconName;
  /** Màu ô icon, mặc định nền nhạt chữ navy */
  iconClassName?: string;
  title: string;
  description?: string | null;
  actions: ReactNode;
}

/** Danh sách kèm nút thao tác cho từng ô (AppTile) trên điện thoại: ghim, phân quyền, sửa, xóa... */
export function ManageSheet({ title, rows, onClose }: { title: string; rows: ManageRow[]; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <ul className="-my-2 divide-y divide-slate-100">
        {rows.map((row) => (
          <li key={row.key} className="py-3">
            <div className="flex items-start gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${row.iconClassName ?? "bg-brand-50 text-brand-700"}`}>
                <Icon name={row.icon} className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{row.title}</p>
                {row.description && <p className="mt-0.5 text-xs text-slate-500">{row.description}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2">{row.actions}</div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
