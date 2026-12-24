import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { AvatarCropModal } from "@/features/personnel/components/AvatarCropModal";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";

const ACCEPTED_IMAGES = "image/jpeg,image/png,image/webp,image/gif,image/bmp";
const MAX_MB = 10;

/**
 * Ảnh đại diện kèm nút Đổi ảnh / Xóa ảnh (không bắt buộc có ảnh). Chọn ảnh xong mở popup căn chỉnh
 * (AvatarCropModal) rồi mới lưu; backend thu nhỏ và nén; đổi hoặc xóa thì ảnh cũ bị xóa luôn.
 */
export function AvatarEditor({
  fullName,
  employeeId,
  avatarVersion,
  upload,
  remove,
  onChanged,
  sizeRem = 4.5,
  className = "",
  compact = false,
  avatarClassName = "",
}: {
  fullName: string;
  employeeId: number | "me";
  avatarVersion: string | null;
  upload: (file: File) => Promise<unknown>;
  remove: () => Promise<unknown>;
  onChanged: () => void;
  sizeRem?: number;
  className?: string;
  /** Chỉ ảnh + 2 nút tròn nhỏ ở góc ảnh (dùng ở trang cá nhân), không có dòng nút và chú thích */
  compact?: boolean;
  avatarClassName?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const uploadMutation = useMutation({
    mutationFn: upload,
    onSuccess: () => {
      setPicked(null);
      onChanged();
      toast.success("Đã lưu ảnh đại diện");
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không tải được ảnh lên. Vui lòng thử lại."),
  });
  const removeMutation = useMutation({
    mutationFn: remove,
    onSuccess: () => {
      setConfirmRemove(false);
      onChanged();
      toast.success("Đã xóa ảnh đại diện");
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được ảnh. Vui lòng thử lại."),
  });
  const busy = uploadMutation.isPending || removeMutation.isPending;

  return (
    <div className={`flex items-center gap-4 ${className}`}>
      <span className="relative shrink-0">
        <EmployeeAvatar
          fullName={fullName}
          employeeId={employeeId}
          avatarVersion={avatarVersion}
          sizeRem={sizeRem}
          className={avatarClassName}
        />
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/70">
            <Icon name="spinner" className="h-5 w-5 animate-spin text-brand-700" />
          </span>
        )}
        {compact && (
          <span className="absolute -bottom-1 -right-1 flex gap-1">
            {avatarVersion && (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                disabled={busy}
                title="Xóa ảnh đại diện"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <Icon name="trash" className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              title={avatarVersion ? "Đổi ảnh đại diện" : "Tải ảnh đại diện lên"}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-brand-700 shadow-sm hover:bg-brand-50 disabled:opacity-50"
            >
              <Icon name="upload" className="h-4 w-4" />
            </button>
          </span>
        )}
      </span>
      <div className={compact ? "hidden" : "min-w-0"}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
          >
            <Icon name="upload" className="h-4 w-4" />
            {avatarVersion ? "Đổi ảnh" : "Tải ảnh lên"}
          </button>
          {avatarVersion && (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
            >
              <Icon name="trash" className="h-4 w-4" />
              Xóa ảnh
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-400">Không bắt buộc. JPG, PNG, WEBP - tối đa {MAX_MB}MB, tự thu nhỏ.</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGES}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > MAX_MB * 1024 * 1024) {
            toast.error(`Ảnh vượt quá ${MAX_MB}MB`);
            return;
          }
          setPicked(file);
        }}
      />
      {picked && (
        <AvatarCropModal
          file={picked}
          saving={uploadMutation.isPending}
          onSave={(cropped) => uploadMutation.mutate(cropped)}
          onCancel={() => setPicked(null)}
        />
      )}
      {confirmRemove && (
        <ConfirmDialog
          title="Xóa ảnh đại diện?"
          message="Ảnh hiện tại sẽ bị xóa hẳn, thay bằng ảnh mặc định."
          confirmLabel="Xóa ảnh"
          tone="danger"
          icon="trash"
          loading={removeMutation.isPending}
          onConfirm={() => removeMutation.mutate()}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </div>
  );
}
