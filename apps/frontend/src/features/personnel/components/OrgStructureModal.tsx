import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { DepartmentSection } from "@/features/personnel/components/DepartmentSection";
import { PositionSection } from "@/features/personnel/components/PositionSection";

/** Cấu hình phòng ban / chức danh (trước là trang Master Data) - chỉ admin mở được. Form nhân viên,
 *  popup phân quyền... lấy dropdown từ dữ liệu này. */
export function OrgStructureModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="Phòng ban & chức danh"
      size="xl"
      onClose={onClose}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <p className="mb-4 text-sm text-slate-500">
        Dữ liệu dùng chung cho form nhân viên, luồng duyệt nghỉ phép (theo Quản lý trực tiếp của chức danh) và phân quyền
        theo chức danh.
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DepartmentSection />
        <PositionSection />
      </div>
    </Modal>
  );
}
