import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getModuleAccess } from "@/api/access";
import { AccessButton } from "@/components/ui/AccessButton";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { KeyAccessModal } from "@/components/ui/KeyAccessModal";
import { Modal } from "@/components/ui/Modal";
import { PERSONNEL_ACCESS_ITEMS, type AccessKeyItem } from "@/config/accessRegistry";

/**
 * Nút "Phân quyền" của trang Hồ sơ nhân sự (chỉ System Admin): cấu hình riêng từng chức năng theo mẫu
 * "Phân quyền xem theo phòng ban / chức danh / tài khoản". Mỗi người luôn xem được hồ sơ và file của chính mình.
 */
export function PersonnelAccessModal({ onClose }: { onClose: () => void }) {
  const [editing, setEditing] = useState<AccessKeyItem | null>(null);

  return (
    <Modal
      title="Phân quyền Hồ sơ nhân sự"
      onClose={onClose}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <p className="mb-4 text-sm text-slate-500">
        Cấu hình riêng cho từng chức năng. Quản trị hệ thống luôn có mọi quyền; mỗi nhân viên luôn xem được hồ sơ và
        file của chính mình ở Trang cá nhân.
      </p>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {PERSONNEL_ACCESS_ITEMS.map((item) => (
          <PermissionRow key={item.key} item={item} onEdit={() => setEditing(item)} />
        ))}
      </ul>

      {editing && <KeyAccessModal item={editing} onClose={() => setEditing(null)} />}
    </Modal>
  );
}

function PermissionRow({ item, onEdit }: { item: AccessKeyItem; onEdit: () => void }) {
  const { data: rule } = useQuery({ queryKey: ["module-access", item.key], queryFn: () => getModuleAccess(item.key) });
  const restricted = !!rule && rule.position_ids.length + rule.user_ids.length + rule.department_ids.length > 0;
  const summary = !rule
    ? "Đang tải..."
    : rule.is_blocked
      ? "Đã chặn - chỉ Quản trị hệ thống"
      : restricted
        ? `Giới hạn: ${rule.department_ids.length} phòng ban, ${rule.position_ids.length} chức danh, ${rule.user_ids.length} tài khoản`
        : item.adminOnlyByDefault
          ? "Mặc định - chỉ Quản trị hệ thống"
          : "Mặc định - tất cả mọi người";

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
        <Icon name={item.icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">{item.title}</p>
        <p className="mt-0.5 text-xs text-slate-500">{item.description}</p>
        <p className={`mt-1 text-xs font-medium ${restricted || rule?.is_blocked ? "text-amber-700" : "text-slate-400"}`}>
          {summary}
        </p>
      </div>
      <AccessButton
        restricted={restricted}
        blocked={rule?.is_blocked}
        defaultTitle={item.adminOnlyByDefault ? "Chỉ Quản trị hệ thống" : "Tất cả được xem"}
        onClick={onEdit}
      />
    </li>
  );
}
