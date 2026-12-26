import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  createEmployee,
  getPersonnelPermissions,
  listDepartments,
  listPositions,
  previewEmployeeCode,
  uploadEmployeeDocument,
} from "@/api/personnel";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { AccountCredentialsCard } from "@/features/personnel/components/AccountCredentialsCard";
import {
  EMPTY_EMPLOYEE_FORM,
  EmployeeFormFields,
  formToEmployeePayload,
} from "@/features/personnel/components/EmployeeFormFields";
import { ACCEPTED_FILES_HINT, FilePickButton } from "@/features/personnel/components/FilePickButton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { reportError } from "@/lib/errorReporter";
import { useEmployeeFormValidation } from "@/features/personnel/useEmployeeFormValidation";
import { getErrorDetail } from "@/lib/errors";
import { ASSIGNABLE_ROLES, ROLE_LABELS, type Role } from "@/types/auth";
import { toast } from "@/lib/toast";
import {
  DOCUMENT_TYPE_LABELS,
  UPLOAD_DOCUMENT_TYPES,
  type DocumentType,
  type EmployeeCreateResult,
  type EmployeeFormValues,
} from "@/types/personnel";

interface EmployeeFormModalProps {
  onClose: () => void;
  onCreated: () => void;
}

const EMPTY_FORM = EMPTY_EMPLOYEE_FORM;

interface PendingFile {
  docType: DocumentType;
  file: File;
}

export function EmployeeFormModal({ onClose, onCreated }: EmployeeFormModalProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EmployeeFormValues>(EMPTY_FORM);
  // File chọn trước, chỉ tải lên Google Drive sau khi hồ sơ đã tạo xong
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [role, setRole] = useState<Role>("employee");
  const [created, setCreated] = useState<EmployeeCreateResult | null>(null);
  const validation = useEmployeeFormValidation(form);

  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: listDepartments,
  });
  const { data: positions = [] } = useQuery({
    queryKey: ["positions"],
    queryFn: listPositions,
  });

  // Backend chỉ nhận upload từ người có quyền "Xem file đính kèm"
  const { data: perms } = useQuery({ queryKey: ["personnel-permissions"], queryFn: getPersonnelPermissions });

  const trimmedName = form.full_name.trim();
  const debouncedName = useDebouncedValue(trimmedName, 300);
  const codePreview = useQuery({
    queryKey: ["employee-code-preview", debouncedName],
    queryFn: () => previewEmployeeCode(debouncedName),
    staleTime: 0,
  });

  const mutation = useMutation({
    mutationFn: async () => {
      // Mã trên form chỉ là xem trước - backend chốt mã thật ngay trong POST này nên
      // có thể khác (tăng số đuôi) nếu có người khác vừa tạo nhân viên trùng mã.
      const employee = await createEmployee({ ...formToEmployeePayload(form), role });

      // Hồ sơ đã tạo rồi: file lỗi không được làm hỏng cả thao tác (bấm Lưu lại sẽ tạo trùng nhân viên)
      const failed: string[] = [];
      for (const { docType, file } of pendingFiles) {
        try {
          await uploadEmployeeDocument(employee.id, file, docType);
        } catch (err) {
          reportError(err);
          failed.push(`${file.name} (${getErrorDetail(err) ?? "lỗi tải lên"})`);
        }
      }
      return { employee, failed };
    },
    onSuccess: ({ employee, failed }) => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["employee-stats"] });
      if (failed.length) {
        toast.error(`Đã tạo hồ sơ nhưng chưa tải lên được: ${failed.join(", ")}. Mở hồ sơ để tải lại.`, { duration: 10000 });
      } else {
        toast.success("Đã tạo hồ sơ nhân sự");
      }
      setCreated(employee); // hiện tài khoản + mật khẩu ban đầu để gửi cho nhân viên
    },
    onError: (err) => {
      validation.showServerError(getErrorDetail(err) ?? "Không thể tạo hồ sơ nhân sự. Vui lòng thử lại.");
    },
  });

  function update<K extends keyof EmployeeFormValues>(key: K, value: EmployeeFormValues[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mutation.isPending || !validation.check()) return;
    mutation.mutate();
  }

  if (created) {
    return (
      <Modal title="Đã tạo hồ sơ nhân sự" onClose={onCreated} size="lg">
        <AccountCredentialsCard
          username={created.username ?? created.employee_code}
          tempPassword={created.temp_password ?? ""}
          onDone={onCreated}
        />
      </Modal>
    );
  }

  return (
    <Modal
      title="Thêm mới hồ sơ nhân sự"
      onClose={() => !mutation.isPending && onClose()}
      size="xl"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form="employee-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : "Lưu hồ sơ"}
          </Button>
        </>
      }
    >
      <form id="employee-form" noValidate onSubmit={handleSubmit} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50/60 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-slate-600">
              Mã NV và tài khoản đăng nhập:{" "}
              <span className="font-mono text-lg font-semibold text-brand-700">
                {codePreview.isFetching || trimmedName !== debouncedName ? "..." : (codePreview.data ?? "—")}
              </span>
            </p>
            <p className="text-xs text-slate-400">Tự sinh từ họ tên, tài khoản được tạo cùng hồ sơ.</p>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Vai trò tài khoản
            <select
              value={role}
              disabled={mutation.isPending}
              onChange={(e) => setRole(e.target.value as Role)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <EmployeeFormFields
          form={form}
          update={update}
          departments={departments}
          positions={positions}
          disabled={mutation.isPending}
          errors={validation.errors}
          onTouch={validation.touch}
        />

        {perms?.can_view_files && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">File hợp đồng & hồ sơ</h3>
            <p className="mt-1 text-xs text-slate-400">{ACCEPTED_FILES_HINT}. File được tải lên khi bấm Lưu hồ sơ.</p>
            <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {UPLOAD_DOCUMENT_TYPES.map((docType) => (
                <div key={docType} className="px-3 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-slate-700">{DOCUMENT_TYPE_LABELS[docType]}</span>
                    <FilePickButton
                      label={DOCUMENT_TYPE_LABELS[docType]}
                      disabled={mutation.isPending}
                      onPick={(files) => setPendingFiles((prev) => [...prev, ...files.map((file) => ({ docType, file }))])}
                    />
                  </div>
                  {pendingFiles
                    .filter((p) => p.docType === docType)
                    .map((pending, index) => (
                      <div key={index} className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                        <Icon name="documents" className="h-4 w-4 shrink-0 text-brand-700" />
                        <span className="min-w-0 flex-1 truncate">{pending.file.name}</span>
                        <button
                          type="button"
                          disabled={mutation.isPending}
                          onClick={() => setPendingFiles((prev) => prev.filter((p) => p !== pending))}
                          aria-label={`Bỏ file ${pending.file.name}`}
                          className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Icon name="close" className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
