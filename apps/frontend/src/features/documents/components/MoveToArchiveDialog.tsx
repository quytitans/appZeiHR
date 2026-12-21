import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { getErrorDetail } from "@/lib/errors";

interface MoveToArchiveDialogProps {
  /** "nhóm" | "tài liệu" */
  kind: string;
  name: string;
  /** Câu bổ sung, vd số tài liệu đi kèm */
  detail?: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

/** Xác nhận xóa nhóm / tài liệu - mục bị xóa chuyển vào Lưu trữ, chưa mất hẳn. */
export function MoveToArchiveDialog({ kind, name, detail, onDelete, onClose }: MoveToArchiveDialogProps) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: onDelete,
    onSuccess: () => {
      for (const key of ["document-groups", "document-group", "documents", "document-archive"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      onClose();
    },
  });

  return (
    <ConfirmDialog
      tone="danger"
      title={`Xóa ${kind}?`}
      confirmLabel="Xóa"
      message={
        <>
          <p>
            <strong className="break-words text-slate-700">{name}</strong> sẽ được chuyển vào Lưu trữ và có thể khôi
            phục lại sau.
          </p>
          {detail && <p className="mt-1">{detail}</p>}
          {mutation.isError && (
            <p role="alert" className="mt-3 text-red-600">
              {getErrorDetail(mutation.error) ?? `Không xóa được ${kind}. Vui lòng thử lại.`}
            </p>
          )}
        </>
      }
      loading={mutation.isPending}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    />
  );
}
