import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useObjectUrl } from "@/hooks/useObjectUrl";
import { toast } from "@/lib/toast";

/** Cạnh ảnh gửi lên (px). Backend thu tiếp về kích thước lưu, gửi dư một chút để giữ nét */
const OUTPUT_SIZE = 512;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.2;
const MOVE_STEP = 10;

interface View {
  zoom: number;
  /** Độ lệch tâm ảnh so với tâm khung (px màn hình) */
  x: number;
  y: number;
}
const INITIAL_VIEW: View = { zoom: 1, x: 0, y: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Căn chỉnh ảnh đại diện trước khi lưu: kéo để di chuyển, phóng to / thu nhỏ bằng thanh trượt, lăn chuột
 * hoặc chụm 2 ngón. Ảnh luôn phủ kín khung (zoom 1 = vừa khít cạnh ngắn). onSave nhận ảnh vuông đã cắt.
 */
export function AvatarCropModal({
  file,
  saving,
  onSave,
  onCancel,
}: {
  file: File;
  saving: boolean;
  onSave: (cropped: File) => void;
  onCancel: () => void;
}) {
  const url = useObjectUrl(file);
  const imageRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [frame] = useState(() => Math.min(288, window.innerWidth - 80));
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<View>(INITIAL_VIEW);

  const baseScale = natural ? frame / Math.min(natural.width, natural.height) : 1;
  const ready = natural !== null && !saving;

  /** Đổi mức zoom quanh tâm khung + dời ảnh, giữ ảnh luôn phủ kín khung */
  function update(factor: number, dx = 0, dy = 0) {
    if (!natural || saving) return;
    setView((prev) => {
      const zoom = clamp(prev.zoom * factor, 1, MAX_ZOOM);
      const ratio = zoom / prev.zoom;
      const maxX = (natural.width * baseScale * zoom - frame) / 2;
      const maxY = (natural.height * baseScale * zoom - frame) / 2;
      return {
        zoom,
        x: clamp(prev.x * ratio + dx, -maxX, maxX),
        y: clamp(prev.y * ratio + dy, -maxY, maxY),
      };
    });
  }
  const updateRef = useRef(update);
  updateRef.current = update;

  // React gắn onWheel dạng passive nên không chặn được cuộn trang -> tự gắn listener
  useEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      updateRef.current(Math.exp(-clamp(e.deltaY, -100, 100) * 0.0015));
    }
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  function onPointerMove(e: React.PointerEvent) {
    const previous = pointers.current.get(e.pointerId);
    if (!previous) return;
    const current = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, current);
    if (!other) {
      update(1, current.x - previous.x, current.y - previous.y);
      return;
    }
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(current.x - other.x, current.y - other.y);
    update(before > 0 ? after / before : 1, (current.x - previous.x) / 2, (current.y - previous.y) / 2);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => update(1, -MOVE_STEP, 0),
      ArrowRight: () => update(1, MOVE_STEP, 0),
      ArrowUp: () => update(1, 0, -MOVE_STEP),
      ArrowDown: () => update(1, 0, MOVE_STEP),
      "+": () => update(1 + ZOOM_STEP),
      "=": () => update(1 + ZOOM_STEP),
      "-": () => update(1 / (1 + ZOOM_STEP)),
    };
    if (!actions[e.key]) return;
    e.preventDefault();
    actions[e.key]();
  }

  function save() {
    const image = imageRef.current;
    if (!image || !natural) return;
    const scale = baseScale * view.zoom;
    const side = frame / scale;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return toast.error("Trình duyệt không xử lý được ảnh này");
    // Nền trắng cho ảnh trong suốt (JPEG không có kênh trong suốt)
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      natural.width / 2 - view.x / scale - side / 2,
      natural.height / 2 - view.y / scale - side / 2,
      side,
      side,
      0,
      0,
      OUTPUT_SIZE,
      OUTPUT_SIZE,
    );
    canvas.toBlob(
      (blob) => {
        if (blob) onSave(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
        else toast.error("Trình duyệt không xử lý được ảnh này");
      },
      "image/jpeg",
      0.92,
    );
  }

  const zoomButton =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-white text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <Modal
      title="Căn chỉnh ảnh đại diện"
      onClose={() => !saving && onCancel()}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
            Hủy
          </Button>
          <Button type="button" onClick={save} disabled={!ready}>
            {saving && <Icon name="spinner" className="h-4 w-4 animate-spin" />}
            {saving ? "Đang lưu..." : "Lưu ảnh"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <div
          ref={frameRef}
          role="group"
          tabIndex={0}
          aria-label="Khung căn ảnh: kéo hoặc dùng phím mũi tên để di chuyển, phím + và - để phóng to, thu nhỏ"
          className="relative cursor-grab touch-none select-none overflow-hidden rounded-xl bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:cursor-grabbing"
          style={{ width: frame, height: frame }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => pointers.current.delete(e.pointerId)}
          onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
          onKeyDown={onKeyDown}
        >
          {url && (
            <img
              ref={imageRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
                if (width && height) setNatural({ width, height });
              }}
              onError={() => {
                toast.error("File không phải ảnh hợp lệ (chấp nhận JPG, PNG, WEBP, GIF, BMP)");
                onCancel();
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
              style={{
                width: natural ? natural.width * baseScale * view.zoom : undefined,
                height: natural ? natural.height * baseScale * view.zoom : undefined,
                transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)`,
                visibility: natural ? "visible" : "hidden",
              }}
            />
          )}
          {/* Phần ngoài vòng tròn bị làm mờ = phần sẽ không thấy trên ảnh đại diện */}
          <span className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(15,23,42,0.5)] ring-2 ring-white" />
        </div>
        <div className="flex w-full max-w-xs items-center gap-3">
          <button
            type="button"
            title="Thu nhỏ"
            aria-label="Thu nhỏ"
            className={zoomButton}
            disabled={!ready || view.zoom <= 1}
            onClick={() => update(1 / (1 + ZOOM_STEP))}
          >
            <Icon name="minus" className="h-4 w-4" />
          </button>
          <input
            type="range"
            aria-label="Mức phóng to"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            disabled={!ready}
            onChange={(e) => update(Number(e.target.value) / view.zoom)}
            className="h-2 min-w-0 flex-1 cursor-pointer accent-brand-700"
          />
          <button
            type="button"
            title="Phóng to"
            aria-label="Phóng to"
            className={zoomButton}
            disabled={!ready || view.zoom >= MAX_ZOOM}
            onClick={() => update(1 + ZOOM_STEP)}
          >
            <Icon name="plus" className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Đặt lại"
            aria-label="Đặt lại vị trí ban đầu"
            className={zoomButton}
            disabled={!ready}
            onClick={() => setView(INITIAL_VIEW)}
          >
            <Icon name="refresh" className="h-4 w-4" />
          </button>
        </div>
        <p className="text-center text-xs text-slate-500">
          Kéo ảnh để chỉnh vị trí, lăn chuột hoặc dùng thanh trượt để phóng to / thu nhỏ.
        </p>
      </div>
    </Modal>
  );
}
