import { getModuleAccess, getModuleAccessDefault, updateModuleAccess } from "@/api/access";
import { AccessControlModal } from "@/components/ui/AccessControlModal";
import type { AccessKeyItem } from "@/config/accessRegistry";

/**
 * Popup phân quyền 1 chức năng chính / quyền phụ lưu theo mã. Mọi nơi (trang chủ, Tài liệu, Hồ sơ nhân sự,
 * Quản lý phân quyền) mở đúng popup này với thông số từ config/accessRegistry.ts -> cùng dữ liệu, cùng
 * query key (["module-access", key]) và cùng danh sách làm mới sau khi lưu.
 */
export function KeyAccessModal({
  item,
  subjectName = item.title,
  onClose,
}: {
  item: AccessKeyItem;
  subjectName?: string;
  onClose: () => void;
}) {
  return (
    <AccessControlModal
      subjectName={subjectName}
      action={item.action}
      adminOnlyByDefault={item.adminOnlyByDefault}
      note={item.note}
      accessQueryKey={["module-access", item.key]}
      loadAccess={() => getModuleAccess(item.key)}
      saveAccess={(rule) => updateModuleAccess(item.key, rule)}
      loadDefault={() => getModuleAccessDefault(item.key)}
      invalidateKeys={item.invalidateKeys}
      onClose={onClose}
    />
  );
}
