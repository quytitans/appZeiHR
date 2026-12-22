import { downloadEmployeeDocument, fetchEmployeeDocumentPreview } from "@/api/personnel";
import { DocumentViewer } from "@/features/documents/components/DocumentViewer";
import { DownloadButton } from "@/features/documents/components/FileActions";
import type { EmployeeDocument } from "@/types/personnel";

/** Nút tải file đính kèm hồ sơ nhân sự (file trên Drive, tải qua API có kiểm tra quyền) */
export function EmployeeDocumentDownload({ employeeId, document }: { employeeId: number; document: EmployeeDocument }) {
  return (
    <DownloadButton
      documentId={document.id}
      fileName={document.file_name}
      download={() => downloadEmployeeDocument(employeeId, document.id, document.file_name)}
    />
  );
}

/** Khung xem trước 1 file đính kèm - cùng trình xem với Tài liệu văn bản ban hành (PDF, Office, ảnh) */
export function EmployeeDocumentViewer({ employeeId, document }: { employeeId: number; document: EmployeeDocument }) {
  return (
    <DocumentViewer
      documentId={document.id}
      fileName={document.file_name}
      previewKey={["employee-document-preview", document.id]}
      fetchPreview={() => fetchEmployeeDocumentPreview(employeeId, document.id)}
      downloadButton={<EmployeeDocumentDownload employeeId={employeeId} document={document} />}
    />
  );
}
