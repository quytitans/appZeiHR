import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

const ACCEPTED_TYPES = ".xlsx,.xls,.csv";

/**
 * Nhập danh sách nhân sự từ file (Excel/CSV) - KHUNG GIAO DIỆN, CHƯA CÓ LOGIC.
 * Hiện chỉ chọn được file; nút "Nhập dữ liệu" khóa. Khi phát triển: thêm API backend
 * (vd POST /personnel/employees/import), đọc file, xem trước + báo lỗi từng dòng rồi mới ghi.
 */
export function EmployeeImportModal({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);

  return (
    <Modal
      title="Nhập danh sách nhân sự từ file"
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button type="button" disabled title="Tính năng đang phát triển">
            <Icon name="upload" className="h-4 w-4" />
            Nhập dữ liệu
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Icon name="refresh" className="mt-0.5 h-4 w-4 shrink-0" />
          Tính năng đang phát triển: hiện chỉ chọn được file, chưa nhập vào hệ thống.
        </p>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-10 text-center hover:border-brand-500 hover:bg-brand-50/50">
          <Icon name="upload" className="h-8 w-8 text-brand-700" />
          <span className="text-sm font-medium text-slate-700">
            {file ? file.name : "Bấm để chọn file Excel (.xlsx, .xls) hoặc CSV"}
          </span>
          <span className="text-xs text-slate-400">Mỗi dòng là một nhân sự, dòng đầu là tiêu đề cột.</span>
          <input
            type="file"
            accept={ACCEPTED_TYPES}
            className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>
    </Modal>
  );
}
