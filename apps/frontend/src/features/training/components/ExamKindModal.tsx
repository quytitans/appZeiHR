import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

const KINDS: { key: "theory" | "practice"; icon: IconName; title: string; description: string; ready: boolean }[] = [
  {
    key: "theory",
    icon: "exam",
    title: "Đề lý thuyết",
    description: "Trắc nghiệm, tự luận, chọn từ ngân hàng câu hỏi.",
    ready: true,
  },
  {
    key: "practice",
    icon: "activity",
    title: "Đánh giá thực hành",
    description: "Cấu hình checklist tiêu chí, người quản lý chấm trực tiếp từng người.",
    ready: true,
  },
];

/** Bước đầu khi bấm Tạo kỳ khảo sát: chọn loại đề của kỳ */
export function ExamKindModal({
  onTheory,
  onPractice,
  onClose,
}: {
  onTheory: () => void;
  onPractice: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Kỳ khảo sát gồm loại đề nào?" onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        {KINDS.map((kind) => (
          <button
            key={kind.key}
            type="button"
            disabled={!kind.ready}
            onClick={kind.key === "theory" ? onTheory : onPractice}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition-colors enabled:hover:border-brand-400 enabled:hover:bg-brand-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:bg-slate-50 sm:flex-col"
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                kind.ready ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-400"
              }`}
            >
              <Icon name={kind.icon} className="h-6 w-6" />
            </span>
            <span className="min-w-0">
              <span className={`block text-sm font-semibold ${kind.ready ? "text-slate-900" : "text-slate-500"}`}>
                {kind.title}
              </span>
              <span className="mt-0.5 block text-sm text-slate-500">{kind.description}</span>
              {!kind.ready && (
                <span className="mt-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                  Đang phát triển
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
