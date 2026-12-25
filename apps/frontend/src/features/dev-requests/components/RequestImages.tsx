import { useQuery } from "@tanstack/react-query";
import { useState, type ChangeEvent } from "react";

import { fetchDevRequestImage } from "@/api/devRequests";
import { Icon } from "@/components/ui/Icon";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { useObjectUrl } from "@/hooks/useObjectUrl";
import { getErrorDetail } from "@/lib/errors";
import type { DevRequestImage } from "@/types/devRequests";

export const MAX_IMAGES = 2;
const MAX_IMAGE_MB = 10;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const tileClass = "h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50";
const focusClass = "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500";

/** Lọc ảnh vừa chọn / dán: đúng loại, đúng dung lượng, không quá số chỗ còn trống */
export function pickImages(files: File[], room: number): { accepted: File[]; error: string | null } {
  const valid = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size > 0 && f.size <= MAX_IMAGE_MB * 1024 * 1024);
  if (valid.length < files.length) {
    return { accepted: valid.slice(0, room), error: `Chỉ nhận ảnh JPG, PNG, WEBP, mỗi ảnh tối đa ${MAX_IMAGE_MB}MB.` };
  }
  return {
    accepted: valid.slice(0, room),
    error: valid.length > room ? `Mỗi đề xuất đính kèm tối đa ${MAX_IMAGES} ảnh.` : null,
  };
}

function Thumbnail({ url, title, onRemove }: { url: string; title: string; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(true)} aria-label={`Xem ảnh ${title}`} className={`${tileClass} block ${focusClass}`}>
        <img src={url} alt={title} className="h-full w-full object-cover" />
      </button>
      {onRemove && <RemoveButton title={title} onRemove={onRemove} />}
      {open && <ImageLightbox url={url} title={title} onClose={() => setOpen(false)} />}
    </div>
  );
}

function RemoveButton({ title, onRemove }: { title: string; onRemove: () => void }) {
  return (
    // Vùng chạm 40px, phần nhìn thấy nhỏ hơn để không che ảnh
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Bỏ ảnh ${title}`}
      className={`absolute -right-2 -top-2 flex h-10 w-10 items-center justify-center rounded-full ${focusClass}`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/80 text-white shadow">
        <Icon name="close" className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}

/** Ảnh đã lưu: tải qua API có kiểm tra quyền (không có link công khai) */
export function SavedImage({
  requestId,
  image,
  onRemove,
}: {
  requestId: number;
  image: DevRequestImage;
  onRemove?: () => void;
}) {
  const { data, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["dev-request-image", requestId, image.id],
    queryFn: () => fetchDevRequestImage(requestId, image.id),
    retry: false,
    staleTime: 5 * 60_000,
    gcTime: 60_000,
  });
  const url = useObjectUrl(data);
  if (url) return <Thumbnail url={url} title={image.file_name} onRemove={onRemove} />;
  return (
    <div className="relative">
      {isError && !isFetching ? (
        <button
          type="button"
          onClick={() => refetch()}
          title={getErrorDetail(error) ?? "Không tải được ảnh"}
          className={`${tileClass} flex flex-col items-center justify-center gap-1 text-xs text-red-600 ${focusClass}`}
        >
          <Icon name="refresh" className="h-4 w-4" />
          Tải lại ảnh
        </button>
      ) : (
        <div role="status" aria-label="Đang tải ảnh" className={`${tileClass} animate-pulse !bg-slate-200`} />
      )}
      {onRemove && <RemoveButton title={image.file_name} onRemove={onRemove} />}
    </div>
  );
}

/** Ảnh vừa chọn, chưa gửi */
export function PickedImage({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useObjectUrl(file);
  return url ? <Thumbnail url={url} title={file.name} onRemove={onRemove} /> : <div className={tileClass} />;
}

export function AddImageTile({ onPick }: { onPick: (files: File[]) => void }) {
  function change(e: ChangeEvent<HTMLInputElement>) {
    onPick(Array.from(e.target.files ?? []));
    e.target.value = ""; // chọn lại đúng ảnh vừa bỏ vẫn nhận
  }
  return (
    <label className="flex h-24 w-24 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs font-medium text-slate-500 transition-colors hover:border-brand-400 hover:bg-brand-50/50 hover:text-brand-700 focus-within:ring-2 focus-within:ring-brand-500">
      <Icon name="image" className="h-6 w-6" />
      Thêm ảnh
      <input type="file" accept={IMAGE_TYPES.join(",")} multiple onChange={change} className="sr-only" />
    </label>
  );
}
