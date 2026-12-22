import { useCallback, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { DocumentList } from "@/features/personnel/components/DocumentList";
import { EmployeeDocumentDownload, EmployeeDocumentViewer } from "@/features/personnel/components/EmployeeDocumentFile";
import { useFullscreen } from "@/hooks/useFullscreen";
import { DOCUMENT_TYPE_LABELS, type Employee, type EmployeeDocument } from "@/types/personnel";

interface EmployeeDocumentsModalProps {
  employee: Employee;
  /** Mở thẳng vào xem 1 tài liệu; bỏ trống thì mở danh sách tài liệu */
  initialDocument?: EmployeeDocument | null;
  onClose: () => void;
}

export function EmployeeDocumentsModal({
  employee,
  initialDocument = null,
  onClose,
}: EmployeeDocumentsModalProps) {
  const [selected, setSelected] = useState<EmployeeDocument | null>(initialDocument);
  const targetRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, toggle } = useFullscreen(targetRef);
  // Mở từ danh sách tài liệu -> đóng bản xem chi tiết thì quay lại danh sách, không đóng hẳn
  const backToList = initialDocument === null && selected !== null;

  const handleClose = useCallback(() => {
    if (backToList) setSelected(null);
    else onClose();
  }, [backToList, onClose]);

  return (
    <Modal
      title={`Tài liệu - ${employee.full_name}`}
      onClose={handleClose}
      size="xl"
      footer={
        <Button variant="secondary" onClick={handleClose}>
          {backToList ? "Quay lại danh sách" : "Đóng"}
        </Button>
      }
    >
      {selected ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
            >
              <Icon name="chevron-left" className="h-4 w-4" />
              Danh sách ({employee.documents.length})
            </button>
            <span className="min-w-0 flex-1 truncate text-sm text-slate-600">
              {DOCUMENT_TYPE_LABELS[selected.doc_type] ?? selected.doc_type}: {selected.file_name}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <EmployeeDocumentDownload employeeId={employee.id} document={selected} />
              <button
                type="button"
                onClick={toggle}
                title={isFullscreen ? "Thoát toàn màn hình" : "Xem toàn màn hình"}
                aria-label={isFullscreen ? "Thoát toàn màn hình" : "Xem toàn màn hình"}
                className="rounded-md p-1.5 text-slate-400 hover:bg-brand-50 hover:text-brand-700"
              >
                <Icon name={isFullscreen ? "minimize" : "maximize"} className="h-4 w-4" />
              </button>
            </span>
          </div>
          <div
            ref={targetRef}
            className={
              isFullscreen
                ? "fixed inset-0 z-[60] bg-white"
                : "h-[65vh] w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
            }
          >
            {isFullscreen && (
              <button
                type="button"
                onClick={toggle}
                className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg bg-white/90 px-3 py-1.5 text-sm font-medium text-brand-700 shadow ring-1 ring-slate-200 hover:bg-white"
              >
                <Icon name="minimize" className="h-4 w-4" />
                Thoát toàn màn hình
              </button>
            )}
            <EmployeeDocumentViewer employeeId={employee.id} document={selected} />
          </div>
        </div>
      ) : (
        <DocumentList documents={employee.documents} onSelect={setSelected} employeeId={employee.id} />
      )}
    </Modal>
  );
}
