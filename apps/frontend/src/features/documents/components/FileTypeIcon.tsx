import { getFileKind, KIND_LABELS, KIND_NAMES } from "@/features/documents/fileTypes";

const SIZES = {
  sm: { box: "h-7 w-6", label: "text-[7px] px-0.5" },
  md: { box: "h-9 w-8", label: "text-[8px] px-1" },
  lg: { box: "h-11 w-10", label: "text-[9px] px-1" },
};

/** Icon tờ giấy kèm nhãn loại file (PDF, DOC, XLS, PPT, ẢNH) - chỉ dùng màu thương hiệu. */
export function FileTypeIcon({ fileName, size = "sm" }: { fileName: string; size?: keyof typeof SIZES }) {
  const kind = getFileKind(fileName);
  const s = SIZES[size];
  return (
    <span className={`relative inline-flex shrink-0 ${s.box}`} title={KIND_NAMES[kind]} aria-hidden="true">
      <svg viewBox="0 0 24 28" className="h-full w-full text-brand-300" fill="none" stroke="currentColor" strokeWidth={1.5}>
        <path d="M4 1.5h10.5L21 8v17.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-23a1 1 0 0 1 1-1Z" fill="white" />
        <path d="M14.5 1.5V8H21" />
      </svg>
      <span
        className={`absolute bottom-[18%] left-0 rounded-sm bg-brand-700 font-bold leading-tight tracking-tight text-white ${s.label}`}
      >
        {KIND_LABELS[kind]}
      </span>
    </span>
  );
}
