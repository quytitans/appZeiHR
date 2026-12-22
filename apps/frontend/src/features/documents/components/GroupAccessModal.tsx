import { getDocumentGroupAccess, getDocumentGroupAccessDefault, updateDocumentGroupAccess } from "@/api/documents";
import { AccessControlModal } from "@/components/ui/AccessControlModal";
import type { DocumentGroup } from "@/types/documents";

/** Phân quyền xem 1 nhóm nghiệp vụ - dùng popup chung AccessControlModal. */
export function GroupAccessModal({ group, onClose }: { group: DocumentGroup; onClose: () => void }) {
  return (
    <AccessControlModal
      subjectName={group.name}
      accessQueryKey={["document-group-access", group.id]}
      loadAccess={() => getDocumentGroupAccess(group.id)}
      saveAccess={(rule) => updateDocumentGroupAccess(group.id, rule)}
      loadDefault={getDocumentGroupAccessDefault}
      invalidateKeys={[["document-groups"]]}
      onClose={onClose}
    />
  );
}
