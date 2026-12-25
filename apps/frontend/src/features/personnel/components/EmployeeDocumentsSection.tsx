import { useMutation, useQueryClient } from "@tanstack/react-query";

import { deleteEmployeeDocument, uploadEmployeeDocument } from "@/api/personnel";
import { DocumentList } from "@/features/personnel/components/DocumentList";
import { ACCEPTED_FILES_HINT, FilePickButton } from "@/features/personnel/components/FilePickButton";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  DOCUMENT_TYPE_LABELS,
  UPLOAD_DOCUMENT_TYPES,
  type DocumentType,
  type Employee,
  type EmployeeDocument,
} from "@/types/personnel";

const DOCUMENT_TYPES = Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[];

interface EmployeeDocumentsSectionProps {
  employee: Employee;
  canManage: boolean;
  onViewDocument: (document: EmployeeDocument) => void;
}

/** File đính kèm của nhân viên, chia theo loại (HĐ thử việc, HĐLĐ...). Tải lên / xóa có hiệu lực ngay
 * (lưu trên Google Drive), không phụ thuộc nút Lưu của form hồ sơ. */
export function EmployeeDocumentsSection({ employee, canManage, onViewDocument }: EmployeeDocumentsSectionProps) {
  const queryClient = useQueryClient();

  function applyUpdated(updated: Employee) {
    queryClient.setQueryData(["employee", employee.id], updated);
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    queryClient.invalidateQueries({ queryKey: ["my-profile"] });
  }

  const uploadMutation = useMutation({
    mutationFn: async ({ docType, files }: { docType: DocumentType; files: File[] }) => {
      // Lần lượt từng file: file sau lỗi thì file trước vẫn đã lưu
      for (const file of files) {
        try {
          applyUpdated(await uploadEmployeeDocument(employee.id, file, docType));
        } catch (err) {
          throw new Error(`${file.name}: ${getErrorDetail(err) ?? "không tải lên được. Vui lòng thử lại."}`, { cause: err });
        }
      }
    },
    onSuccess: (_, { docType, files }) => toast.success(`Đã tải lên ${files.length} file ${DOCUMENT_TYPE_LABELS[docType]}`),
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (doc: EmployeeDocument) => deleteEmployeeDocument(employee.id, doc.id),
    onSuccess: (updated) => {
      applyUpdated(updated);
      toast.success("Đã xóa file");
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không thể xóa file. Vui lòng thử lại."),
  });

  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        File hợp đồng & hồ sơ ({employee.documents.length})
      </h3>
      {canManage && <p className="mt-1 text-xs text-slate-400">{ACCEPTED_FILES_HINT}. File được lưu ngay khi tải lên.</p>}

      <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {DOCUMENT_TYPES.map((docType) => {
          const documents = employee.documents.filter((d) => d.doc_type === docType);
          const canUpload = UPLOAD_DOCUMENT_TYPES.includes(docType);
          if (!canUpload && documents.length === 0) return null; // loại cũ: chỉ hiện khi còn file
          return (
            <div key={docType} className="px-3 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-700">{DOCUMENT_TYPE_LABELS[docType]}</span>
                {canManage && canUpload ? (
                  <FilePickButton
                    label={DOCUMENT_TYPE_LABELS[docType]}
                    disabled={uploadMutation.isPending}
                    loading={uploadMutation.isPending && uploadMutation.variables?.docType === docType}
                    onPick={(files) => uploadMutation.mutate({ docType, files })}
                  />
                ) : (
                  documents.length === 0 && <span className="text-sm text-slate-300">Chưa có file</span>
                )}
              </div>
              {documents.length > 0 && (
                <div className="mt-2">
                  <DocumentList
                    documents={documents}
                    onSelect={onViewDocument}
                    onDelete={canManage ? (doc) => deleteMutation.mutate(doc) : undefined}
                    employeeId={employee.id}
                    deletingId={deleteMutation.isPending ? deleteMutation.variables?.id : null}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
