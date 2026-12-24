import { getDocumentGroupAccess, getDocumentGroupAccessDefault, updateDocumentGroupAccess } from "@/api/documents";
import { AccessControlModal } from "@/components/ui/AccessControlModal";

/** Phân quyền xem 1 nhóm nghiệp vụ - mở từ trang Tài liệu và từ trang Quản lý phân quyền (cùng popup). */
export function GroupAccessModal({ group, onClose }: { group: { id: number; name: string }; onClose: () => void }) {
  return (
    <AccessControlModal
      subjectName={group.name}
      accessQueryKey={["document-group-access", group.id]}
      loadAccess={() => getDocumentGroupAccess(group.id)}
      saveAccess={(rule) => updateDocumentGroupAccess(group.id, rule)}
      loadDefault={getDocumentGroupAccessDefault}
      invalidateKeys={[["document-groups"], ["document-group"], ["documents"], ["document-shortcuts"]]}
      onClose={onClose}
    />
  );
}
