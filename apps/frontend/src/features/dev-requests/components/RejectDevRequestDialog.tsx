import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { updateDevRequestStatus } from "@/api/devRequests";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";
import type { DevRequest } from "@/types/devRequests";

/** Admin từ chối 1 đề xuất - bắt buộc nhập lý do (người gửi sẽ thấy lý do này) */
export function RejectDevRequestDialog({
  request,
  onClose,
  onDone,
}: {
  request: DevRequest;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState(request.reject_reason ?? "");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => updateDevRequestStatus(request.id, "rejected", reason.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dev-requests"] });
      onDone(`Đã từ chối đề xuất "${request.title}".`);
      onClose();
    },
    onError: (err) => setError(getErrorDetail(err) ?? "Không từ chối được đề xuất."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Bắt buộc nhập lý do từ chối.");
      return;
    }
    setError(null);
    mutation.mutate();
  }

  return (
    <Modal
      title="Từ chối đề xuất"
      onClose={onClose}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button
            type="submit"
            form="reject-dev-request-form"
            disabled={mutation.isPending}
            className="!bg-red-600 hover:!bg-red-700 focus-visible:!ring-red-500"
          >
            {mutation.isPending ? "Đang lưu..." : "Từ chối đề xuất"}
          </Button>
        </div>
      }
    >
      <form id="reject-dev-request-form" onSubmit={submit} className="space-y-3 text-sm">
        <p className="text-slate-600">
          Đề xuất: <strong className="text-slate-900">{request.title}</strong>
          {request.created_by_name && <span className="text-slate-500"> · gửi bởi {request.created_by_name}</span>}
        </p>
        <label className="block">
          <span className="block font-medium text-slate-700">
            Lý do từ chối <span className="text-red-600">*</span>
          </span>
          <textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error && e.target.value.trim()) setError(null);
            }}
            rows={4}
            maxLength={5000}
            autoFocus
            placeholder="vd: Trùng với đề xuất đã có / Ngoài phạm vi hệ thống / Đã có cách làm khác..."
            aria-invalid={!!error}
            className={`mt-1 w-full resize-y rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
              error
                ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
                : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
            }`}
          />
          <span className="mt-1 block text-xs text-slate-500">
            Người gửi sẽ thấy lý do này trong danh sách đề xuất của họ.
          </span>
        </label>
        {error && <p className="text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
