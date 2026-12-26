import { createGroupCategory, deleteGroupCategory, listGroupCategories, renameGroupCategory } from "@/api/documents";
import { CategoryManagerModal } from "@/components/ui/CategoryManagerModal";

/** Danh mục của 1 nhóm nghiệp vụ */
export function DocumentCategoryManagerModal({
  groupId,
  groupName,
  onClose,
}: {
  groupId: number;
  groupName: string;
  onClose: () => void;
}) {
  return (
    <CategoryManagerModal
      title={`Danh mục tài liệu · ${groupName}`}
      itemLabel="tài liệu"
      placeholder="Tên danh mục mới, vd: Công văn"
      queryKey={["document-categories", groupId]}
      invalidateKeys={[["documents"]]}
      load={() => listGroupCategories(groupId)}
      getCount={(category) => category.document_count}
      create={(name) => createGroupCategory(groupId, name)}
      rename={(id, name) => renameGroupCategory(groupId, id, name)}
      remove={(id) => deleteGroupCategory(groupId, id)}
      emptyDeleteNote={'Nếu có tài liệu trong Lưu trữ thuộc danh mục này, chúng sẽ chuyển sang "Khác".'}
      onClose={onClose}
    />
  );
}
