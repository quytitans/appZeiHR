import { EXAM_STATUS_LABELS, type ExamStatus } from "@/types/exam";

export function ExamStatusBadge({ status }: { status: ExamStatus }) {
  return (
    <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${
        status === "published" ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-600"
      }`}>
      {EXAM_STATUS_LABELS[status]}
    </span>
  );
}
