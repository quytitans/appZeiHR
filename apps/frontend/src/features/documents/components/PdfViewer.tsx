import { useCallback, useEffect, useRef, useState } from "react";
import { GlobalWorkerOptions, getDocument, version } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

import { Icon } from "@/components/ui/Icon";
import { reportError } from "@/lib/errorReporter";

// Bản "legacy" của pdf.js chạy được cả trên trình duyệt điện thoại đời cũ (Safari iOS, Android WebView).
GlobalWorkerOptions.workerSrc = workerUrl;

// Bộ giải mã ảnh scan, bảng mã, font chuẩn: pdf.js chỉ tải khi file cần. Bản build: xem pdfjsResources
// trong vite.config.ts; lúc dev Vite phục vụ thẳng từ node_modules.
const PDFJS_BASE = new URL(
  import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : `/assets/pdfjs-${version}/`,
  window.location.origin,
).href;
const PDFJS_RESOURCES = {
  wasmUrl: `${PDFJS_BASE}wasm/`,
  cMapUrl: `${PDFJS_BASE}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${PDFJS_BASE}standard_fonts/`,
};

const MIN_SCALE = 0.25;
const MAX_SCALE = 4;
const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const PAGE_GAP = 12;
const SIDE_PADDING = 16;

type PageSize = { width: number; height: number };

/**
 * Trình xem PDF tự vẽ bằng pdf.js (của Mozilla) thay vì nhờ trình xem PDF của trình duyệt — trình duyệt
 * điện thoại thường không hiển thị PDF trong khung. Cuộn liên tục, chỉ vẽ trang gần vùng nhìn thấy,
 * có thanh lật trang và phóng to/thu nhỏ (mặc định vừa chiều ngang).
 */
export function PdfViewer({ blob, fileName }: { blob: Blob; fileName: string }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");

  // Mở tài liệu từ blob, lấy kích thước mọi trang (để giữ chỗ đúng tỉ lệ trước khi vẽ)
  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof getDocument> | null = null;
    setDoc(null);
    setSizes([]);
    setLoadError(null);
    setCurrentPage(1);
    setPageInput("1");
    const task = (async () => {
      const data = new Uint8Array(await blob.arrayBuffer());
      if (cancelled) return;
      loadingTask = getDocument({ data, ...PDFJS_RESOURCES });
      const loaded = await loadingTask.promise;
      const result: PageSize[] = [];
      for (let i = 1; i <= loaded.numPages; i++) {
        const page = await loaded.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        result.push({ width: vp.width, height: vp.height });
        if (cancelled) return;
      }
      if (cancelled) return;
      setSizes(result);
      setDoc(loaded);
    })();
    task.catch((err: unknown) => {
      if (cancelled) return;
      const name = err instanceof Error ? err.name : "";
      if (name !== "PasswordException") reportError(err);
      setLoadError(
        name === "PasswordException"
          ? "File PDF có mật khẩu, không xem trước được. Vui lòng tải về để mở."
          : "Không đọc được file PDF này. Vui lòng tải về để mở.",
      );
    });
    return () => {
      cancelled = true;
      void loadingTask?.destroy();
    };
  }, [blob]);

  // Theo dõi chiều rộng khung để tính mức "vừa chiều ngang"
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const maxWidth = sizes.reduce((max, s) => Math.max(max, s.width), 0);
  const fitScale =
    maxWidth > 0 && containerWidth > 0
      ? clamp((containerWidth - SIDE_PADDING * 2) / maxWidth, MIN_SCALE, 2)
      : 1;
  const scale = zoom === "fit" ? fitScale : zoom;
  const numPages = sizes.length;

  // Trang hiện tại = trang chứa điểm 1/3 chiều cao khung nhìn
  const updateCurrentPage = useCallback(() => {
    const el = scrollRef.current;
    if (!el || numPages === 0) return;
    const probe = el.scrollTop + el.clientHeight / 3;
    let page = 1;
    for (let i = 0; i < numPages; i++) {
      const node = pageRefs.current[i];
      if (node && node.offsetTop <= probe) page = i + 1;
    }
    setCurrentPage(page);
    setPageInput(String(page));
  }, [numPages]);

  useEffect(() => {
    updateCurrentPage();
  }, [scale, updateCurrentPage]);

  const goToPage = (page: number) => {
    const target = clamp(Math.round(page), 1, numPages);
    const node = pageRefs.current[target - 1];
    const el = scrollRef.current;
    if (node && el) el.scrollTo({ top: node.offsetTop - PAGE_GAP });
    setCurrentPage(target);
    setPageInput(String(target));
  };

  // Phóng to/thu nhỏ giữ nguyên trang đang đọc
  const applyZoom = (next: number | "fit") => {
    const el = scrollRef.current;
    const node = pageRefs.current[currentPage - 1];
    const offsetInPage = el && node ? (el.scrollTop - node.offsetTop) / Math.max(node.offsetHeight, 1) : 0;
    setZoom(next);
    requestAnimationFrame(() => {
      const n = pageRefs.current[currentPage - 1];
      if (el && n) el.scrollTop = n.offsetTop + offsetInPage * n.offsetHeight;
    });
  };
  const zoomIn = () => applyZoom(ZOOM_STEPS.find((s) => s > scale + 0.01) ?? MAX_SCALE);
  const zoomOut = () => applyZoom([...ZOOM_STEPS].reverse().find((s) => s < scale - 0.01) ?? MIN_SCALE);

  const toolbarButton =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-brand-50 hover:text-brand-700 disabled:pointer-events-none disabled:opacity-40";

  return (
    <div className="flex h-full flex-col bg-slate-100">
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-slate-200 bg-white px-2 py-1.5 text-sm">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={toolbarButton}
            onClick={() => goToPage(currentPage - 1)}
            disabled={!doc || currentPage <= 1}
            aria-label="Trang trước"
            title="Trang trước"
          >
            <Icon name="chevron-left" className="h-4 w-4" />
          </button>
          <form
            className="flex items-center gap-1 text-slate-600"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(pageInput);
              if (Number.isFinite(n) && n >= 1) goToPage(n);
              else setPageInput(String(currentPage));
            }}
          >
            <input
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
              onBlur={() => setPageInput(String(currentPage))}
              inputMode="numeric"
              disabled={!doc}
              aria-label="Số trang"
              className="h-8 w-11 rounded-lg border border-slate-200 text-center text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <span className="whitespace-nowrap">/ {numPages || "–"}</span>
          </form>
          <button
            type="button"
            className={toolbarButton}
            onClick={() => goToPage(currentPage + 1)}
            disabled={!doc || currentPage >= numPages}
            aria-label="Trang sau"
            title="Trang sau"
          >
            <Icon name="chevron-right" className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={toolbarButton}
            onClick={zoomOut}
            disabled={!doc || scale <= MIN_SCALE + 0.01}
            aria-label="Thu nhỏ"
            title="Thu nhỏ"
          >
            <Icon name="minus" className="h-4 w-4" />
          </button>
          <span className="w-12 text-center tabular-nums text-slate-600">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            className={toolbarButton}
            onClick={zoomIn}
            disabled={!doc || scale >= MAX_SCALE - 0.01}
            aria-label="Phóng to"
            title="Phóng to"
          >
            <Icon name="plus" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => applyZoom("fit")}
            disabled={!doc || zoom === "fit"}
            className="ml-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 disabled:pointer-events-none disabled:opacity-40"
          >
            Vừa khung
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        onScroll={updateCurrentPage}
        className="relative min-h-0 flex-1 overflow-auto"
        style={{ padding: `${PAGE_GAP}px ${SIDE_PADDING}px` }}
      >
        {loadError ? (
          <p className="mx-auto mt-10 max-w-sm text-center text-sm text-slate-600">{loadError}</p>
        ) : !doc ? (
          <div className="flex h-full items-center justify-center">
            <span className="relative h-10 w-10">
              <span className="absolute inset-0 rounded-full border-4 border-brand-100" />
              <span className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-brand-700" />
            </span>
          </div>
        ) : (
          <div className="flex w-max min-w-full flex-col items-center" style={{ gap: PAGE_GAP }}>
            {sizes.map((size, index) => (
              <PdfPage
                key={index}
                pageRef={(node) => {
                  pageRefs.current[index] = node;
                }}
                doc={doc}
                pageNumber={index + 1}
                size={size}
                scale={scale}
                root={scrollRef}
                label={`${fileName} — trang ${index + 1}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

type PdfPageProps = {
  doc: PDFDocumentProxy;
  pageNumber: number;
  size: PageSize;
  scale: number;
  root: React.RefObject<HTMLDivElement>;
  label: string;
  pageRef: (node: HTMLDivElement | null) => void;
};

/** Một trang: giữ chỗ đúng kích thước, chỉ vẽ khi gần vùng nhìn thấy, vẽ lại khi đổi mức phóng. */
function PdfPage({ doc, pageNumber, size, scale, root, label, pageRef }: PdfPageProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      root: root.current,
      rootMargin: "600px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    // Đợi một nhịp để khi bấm +/- liên tục chỉ vẽ mức cuối cùng
    const timer = window.setTimeout(async () => {
      try {
        const page = await doc.getPage(pageNumber);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        // Vẽ theo mật độ điểm ảnh của màn hình để chữ nét trên điện thoại; giới hạn để không quá nặng
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
        const maxPixels = 16_000_000;
        let outputScale = scale * pixelRatio;
        const area = size.width * size.height * outputScale * outputScale;
        if (area > maxPixels) outputScale *= Math.sqrt(maxPixels / area);
        const viewport = page.getViewport({ scale: outputScale });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        renderTask = page.render({ canvas, viewport });
        await renderTask.promise;
        if (!cancelled) setRendered(true);
      } catch (err) {
        if (err instanceof Error && err.name === "RenderingCancelledException") return;
        if (cancelled) return;
        reportError(err);
        setRendered(false);
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      renderTask?.cancel();
    };
  }, [doc, pageNumber, scale, size, visible]);

  const width = Math.floor(size.width * scale);
  const height = Math.floor(size.height * scale);

  return (
    <div
      ref={(node) => {
        wrapperRef.current = node;
        pageRef(node);
      }}
      className="relative shrink-0 bg-white shadow-md"
      style={{ width, height }}
      aria-label={label}
    >
      {!rendered && (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">
          {pageNumber}
        </span>
      )}
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
