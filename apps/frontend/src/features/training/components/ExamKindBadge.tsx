import { EXAM_KIND_LABELS, type ExamKind } from "@/types/exam";

/** Lý thuyết: viền · Thực hành: nền - phân biệt được mà không cần thêm màu ngoài bộ nhận diện */
export function ExamKindBadge({ kind }: { kind: ExamKind }) {
  return (
    <span
      className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        kind === "theory" ? "bg-white text-brand-700 ring-brand-200" : "bg-brand-100 text-brand-800 ring-brand-100"
      }`}
    >
      {EXAM_KIND_LABELS[kind]}
    </span>
  );
}
