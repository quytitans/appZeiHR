import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { createDevRequest, updateDevRequest } from "@/api/devRequests";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";
import {
  DEV_STATUS_LABELS,
  PRIORITY_LABELS,
  type DevRequest,
  type DevRequestPriority,
  type DevRequestStatus,
} from "@/types/devRequests";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:bg-slate-50 disabled:text-slate-500";

const PRIORITIES = Object.keys(PRIORITY_LABELS) as DevRequestPriority[];
const STATUSES = Object.keys(DEV_STATUS_LABELS) as DevRequestStatus[];

const PRIORITY_HINTS: Record<DevRequestPriority, string> = {
  low: "góp ý, cải tiến nhỏ, làm khi có thời gian.",
  medium: "cần có trong thời gian tới, hiện vẫn làm việc được.",
  high: "đang gây gián đoạn công việc hoặc ảnh hưởng nhiều người, cần xử lý gấp.",
};

const PRIORITY_TONES: Record<DevRequestPriority, { text: string; border: string; bg: string; bar: string }> = {
  low: {
    text: "text-slate-800",
    border: "border-slate-500",
    bg: "bg-slate-50",
    bar: "bg-slate-500",
  },
  medium: {
    text: "text-brand-700",
    border: "border-brand-700",
    bg: "bg-brand-50",
    bar: "bg-brand-700",
  },
  high: {
    text: "text-red-700",
    border: "border-red-500",
    bg: "bg-red-50",
    bar: "bg-red-600",
  },
};

/**
 * Form gửi / sửa đề xuất phát triển. Trạng thái: người gửi chỉ xem (luôn bắt đầu là "Mới"),
 * System Admin chọn được.
 */
export function DevRequestFormModal({
  request,
  isAdmin,
  onClose,
  onSaved,
}: {
  /** Có = sửa đề xuất này; không có = gửi mới */
  request?: DevRequest | null;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(request?.title ?? "");
  const [description, setDescription] = useState(request?.description ?? "");
  const [priority, setPriority] = useState<DevRequestPriority>(request?.priority ?? "medium");
  const [status, setStatus] = useState<DevRequestStatus>(request?.status ?? "new");
  const [rejectReason, setRejectReason] = useState(request?.reject_reason ?? "");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        priority,
        ...(isAdmin
          ? {
              status,
              ...(status === "rejected" ? { reject_reason: rejectReason.trim() } : {}),
            }
          : {}),
      };
      return request ? updateDevRequest(request.id, payload) : createDevRequest(payload);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["dev-requests"] });
      onSaved(request ? `Đã lưu thay đổi "${saved.title}".` : `Đã gửi đề xuất "${saved.title}".`);
      onClose();
    },
    onError: (err) => setError(getErrorDetail(err) ?? "Không gửi được đề xuất. Vui lòng thử lại."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (request && !request.can_edit) {
      setError("Đề xuất đã được tiếp nhận xử lý, không sửa được nữa.");
      return;
    }
    if (!title.trim() || !description.trim()) {
      setError("Cần nhập tiêu đề và mô tả.");
      return;
    }
    if (isAdmin && status === "rejected" && !rejectReason.trim()) {
      setError("Bắt buộc nhập lý do từ chối.");
      return;
    }
    setError(null);
    mutation.mutate();
  }

  return (
    <Modal
      title={request ? "Sửa đề xuất phát triển" : "Gửi đề xuất phát triển"}
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form="dev-request-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang gửi..." : request ? "Lưu thay đổi" : "Gửi đề xuất"}
          </Button>
        </div>
      }
    >
      <form id="dev-request-form" onSubmit={submit} className="space-y-4 text-sm">
        <label className="block">
          <span className="font-medium text-slate-700">
            Tiêu đề <span className="text-red-600">*</span>
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={255}
            autoFocus
            placeholder="vd: Thêm chức năng xuất PDF bảng chấm công"
            className={`${inputClass} mt-1`}
          />
        </label>

        <label className="block">
          <span className="font-medium text-slate-700">
            Mô tả chức năng cần sửa / bổ sung <span className="text-red-600">*</span>
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={7}
            maxLength={10000}
            placeholder={"Đang ở màn nào, hiện tại thế nào, mong muốn thế nào.\nNếu là lỗi: các bước làm để gặp lỗi."}
            className={`${inputClass} mt-1 resize-y`}
          />
        </label>

        <fieldset>
          <legend className="font-medium text-slate-700">
            Mức độ ưu tiên <span className="font-normal text-slate-400">(bấm để chọn)</span>
          </legend>
          <div role="radiogroup" className="mt-1 grid grid-cols-3 gap-2">
            {PRIORITIES.map((p, index) => {
              const active = priority === p;
              const tone = PRIORITY_TONES[p];
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPriority(p)}
                  className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    active
                      ? `border-2 ${tone.border} ${tone.bg} ${tone.text}`
                      : "border-slate-300 bg-white text-slate-600 shadow-sm hover:border-brand-400 hover:bg-brand-50/50 hover:text-slate-900 active:scale-[0.98]"
                  }`}
                >
                  {/* Cột sóng 1-3 vạch thể hiện mức */}
                  <span aria-hidden className="flex h-3 items-end gap-0.5">
                    {[0, 1, 2].map((bar) => (
                      <span
                        key={bar}
                        className={`w-1 rounded-sm ${["h-1.5", "h-2.5", "h-3"][bar]} ${
                          bar <= index ? (active ? tone.bar : "bg-slate-400") : "bg-slate-300/70"
                        }`}
                      />
                    ))}
                  </span>
                  {PRIORITY_LABELS[p]}
                  {active && (
                    <span
                      className={`absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full text-white ${tone.bar}`}
                    >
                      <Icon name="check" className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            <span className={`font-medium ${PRIORITY_TONES[priority].text}`}>{PRIORITY_LABELS[priority]}:</span>{" "}
            {PRIORITY_HINTS[priority]}
          </p>
          <p className="mt-2 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
            <Icon name="lightbulb" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Vui lòng đánh giá đúng mức độ cần thiết. Chỉ chọn <strong>Cao</strong> khi việc đang bị gián đoạn hoặc ảnh
              hưởng nhiều người; nếu đề xuất nào cũng "Cao" thì quản trị viên không biết việc nào cần làm trước.
            </span>
          </p>
        </fieldset>

        {isAdmin ? (
          <div>
            <label className="block">
              <span className="block font-medium text-slate-700">Trạng thái</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DevRequestStatus)}
                className={`${inputClass} mt-1 bg-white`}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {DEV_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            {status === "rejected" && (
              <label className="mt-3 block">
                <span className="block font-medium text-slate-700">
                  Lý do từ chối <span className="text-red-600">*</span>
                </span>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={3}
                  maxLength={5000}
                  placeholder="Người gửi sẽ thấy lý do này"
                  className={`${inputClass} mt-1 resize-y`}
                />
              </label>
            )}
          </div>
        ) : (
          <div>
            <span className="block font-medium text-slate-700">Trạng thái</span>
            <div className="mt-1 flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="mt-0.5 inline-flex shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-inset ring-brand-200">
                {DEV_STATUS_LABELS[status]}
              </span>
              <span className="text-xs leading-relaxed text-slate-500">
                Quản trị viên cập nhật trạng thái khi tiếp nhận. Bạn sửa / xóa được khi đề xuất còn ở trạng thái
                &quot;Mới&quot;.
              </span>
            </div>
          </div>
        )}

        {error && <p className="text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
