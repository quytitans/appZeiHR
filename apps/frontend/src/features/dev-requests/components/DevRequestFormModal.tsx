import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ClipboardEvent, type FormEvent } from "react";

import { createDevRequest, updateDevRequest } from "@/api/devRequests";
import { BlockingLoader } from "@/components/ui/BlockingLoader";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import {
  AddImageTile,
  MAX_IMAGES,
  PickedImage,
  pickImages,
  SavedImage,
} from "@/features/dev-requests/components/RequestImages";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  DEV_KIND_LABELS,
  DEV_STATUS_LABELS,
  PRIORITY_LABELS,
  type DevRequest,
  type DevRequestKind,
  type DevRequestPriority,
  type DevRequestStatus,
} from "@/types/devRequests";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:bg-slate-50 disabled:text-slate-500";

const KINDS = Object.keys(DEV_KIND_LABELS) as DevRequestKind[];
const KIND_ICONS: Record<DevRequestKind, IconName> = { bug: "alert", improvement: "edit", feature: "lightbulb" };
const PLACEHOLDERS: Record<DevRequestKind, { title: string; description: string }> = {
  bug: {
    title: "vd: Bấm Lưu ở bảng chấm công thì báo lỗi",
    description: "Đang ở màn nào, làm các bước gì thì gặp lỗi.\nMàn hình báo gì, đúng ra phải thế nào.",
  },
  improvement: {
    title: "vd: Danh sách nhân sự nên lọc được theo cơ sở",
    description: "Đang ở màn nào, hiện tại thế nào, mong muốn thế nào.",
  },
  feature: {
    title: "vd: Thêm chức năng xuất PDF bảng chấm công",
    description: "Cần tính năng gì, ai dùng, dùng để làm gì.",
  },
};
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
  const [kind, setKind] = useState<DevRequestKind | null>(request?.kind ?? null);
  const [title, setTitle] = useState(request?.title ?? "");
  const [description, setDescription] = useState(request?.description ?? "");
  const [priority, setPriority] = useState<DevRequestPriority>(request?.priority ?? "medium");
  const [status, setStatus] = useState<DevRequestStatus>(request?.status ?? "new");
  const [rejectReason, setRejectReason] = useState(request?.reject_reason ?? "");
  const [savedImages, setSavedImages] = useState(request?.images ?? []);
  const [newImages, setNewImages] = useState<File[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Đề xuất "Đã xử lý" không giữ ảnh
  const allowImages = status !== "done";

  function addImages(files: File[]) {
    const { accepted, error: problem } = pickImages(files, MAX_IMAGES - savedImages.length - newImages.length);
    if (accepted.length) setNewImages((prev) => [...prev, ...accepted]);
    setImageError(problem);
  }

  /** Ctrl+V ảnh chụp màn hình ở bất kỳ đâu trong form */
  function handlePaste(e: ClipboardEvent) {
    const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
    if (!files.length || !allowImages) return;
    e.preventDefault();
    addImages(files);
  }

  const mutation = useMutation({
    mutationFn: (chosenKind: DevRequestKind) => {
      const payload = {
        kind: chosenKind,
        title: title.trim(),
        description: description.trim(),
        priority,
        images: allowImages ? newImages : [],
        keep_image_ids: savedImages.map((i) => i.id),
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
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không gửi được đề xuất. Vui lòng thử lại."),
  });

  // Gửi xong ngay thì không hiện lớp chờ, tránh nháy màn hình
  const [showLoader, setShowLoader] = useState(false);
  useEffect(() => {
    if (!mutation.isPending) {
      setShowLoader(false);
      return;
    }
    const timer = window.setTimeout(() => setShowLoader(true), 300);
    return () => window.clearTimeout(timer);
  }, [mutation.isPending]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (request && !request.can_edit) {
      setError("Đề xuất đã được tiếp nhận xử lý, không sửa được nữa.");
      return;
    }
    if (!kind) {
      setError("Cần chọn loại đề xuất.");
      document.getElementById("dev-request-kind")?.scrollIntoView({ block: "center" });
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
    if (mutation.isPending) return;
    setError(null);
    mutation.mutate(kind);
  }

  return (
    <Modal
      title={request ? "Sửa đề xuất phát triển" : "Gửi đề xuất phát triển"}
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex w-full justify-end gap-2 max-sm:[&>button]:flex-1">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form="dev-request-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang gửi..." : request ? "Lưu thay đổi" : "Gửi đề xuất"}
          </Button>
        </div>
      }
    >
      <form id="dev-request-form" onSubmit={submit} onPaste={handlePaste} className="space-y-4 text-sm">
        <fieldset id="dev-request-kind">
          <legend className="font-medium text-slate-700">
            Loại <span className="text-red-600">*</span>
          </legend>
          <div role="radiogroup" className="mt-1 grid gap-2 sm:grid-cols-3">
            {KINDS.map((k) => {
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setKind(k);
                    setError(null);
                  }}
                  className={`flex min-h-[2.75rem] items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    active
                      ? k === "bug"
                        ? "border-red-500 bg-red-50 text-red-700 ring-1 ring-inset ring-red-500"
                        : "border-brand-700 bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-700"
                      : `bg-white text-slate-600 hover:border-brand-400 hover:text-slate-900 ${error && !kind ? "border-red-400" : "border-slate-300"}`
                  }`}
                >
                  <Icon name={KIND_ICONS[k]} className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">{DEV_KIND_LABELS[k]}</span>
                  {active && <Icon name="check" className="h-4 w-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="block">
          <span className="font-medium text-slate-700">
            Tiêu đề <span className="text-red-600">*</span>
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={255}
            placeholder={PLACEHOLDERS[kind ?? "feature"].title}
            className={`${inputClass} mt-1`}
          />
        </label>

        <label className="block">
          <span className="font-medium text-slate-700">
            {kind === "bug" ? "Mô tả lỗi" : "Mô tả chức năng cần sửa / bổ sung"} <span className="text-red-600">*</span>
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={7}
            maxLength={10000}
            placeholder={PLACEHOLDERS[kind ?? "improvement"].description}
            className={`${inputClass} mt-1 resize-y`}
          />
        </label>

        {allowImages && (
          <div>
            <p className="font-medium text-slate-700">
              Ảnh minh họa{" "}
              <span className="font-normal text-slate-400">
                (không bắt buộc, {savedImages.length + newImages.length}/{MAX_IMAGES})
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-3">
              {request &&
                savedImages.map((image) => (
                  <SavedImage
                    key={image.id}
                    requestId={request.id}
                    image={image}
                    onRemove={() => {
                      setSavedImages((prev) => prev.filter((i) => i.id !== image.id));
                      setImageError(null);
                    }}
                  />
                ))}
              {newImages.map((file, index) => (
                <PickedImage
                  key={`${index}-${file.name}-${file.lastModified}`}
                  file={file}
                  onRemove={() => {
                    setNewImages((prev) => prev.filter((f) => f !== file));
                    setImageError(null);
                  }}
                />
              ))}
              {savedImages.length + newImages.length < MAX_IMAGES && <AddImageTile onPick={addImages} />}
            </div>
            {imageError && <p className="mt-1.5 text-xs text-red-600">{imageError}</p>}
            <p className="mt-1.5 text-xs text-slate-500">
              <span className="hidden sm:inline">Dán ảnh chụp màn hình bằng Ctrl+V cũng được. </span>
              Ảnh bị xóa vĩnh viễn khi đề xuất chuyển sang &quot;{DEV_STATUS_LABELS.done}&quot;.
            </p>
          </div>
        )}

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
                  className={`relative flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-1 py-2.5 text-sm font-medium transition sm:gap-2 sm:px-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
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
      {showLoader && (
        <BlockingLoader
          icon={allowImages && newImages.length ? "upload" : "lightbulb"}
          title={request ? "Đang lưu thay đổi" : "Đang gửi đề xuất"}
          message={
            allowImages && newImages.length
              ? `Đang tải ${newImages.length} ảnh lên. Vui lòng chờ và không thoát trang khi chưa xong.`
              : "Vui lòng chờ và không thoát trang khi chưa xong."
          }
        />
      )}
    </Modal>
  );
}
