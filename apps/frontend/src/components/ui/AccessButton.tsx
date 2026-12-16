import { Icon } from "@/components/ui/Icon";

/** Nút "Phân quyền" trên thẻ đối tượng; khi đang giới hạn người xem thì tô nền + chấm báo. */
export function AccessButton({ restricted, onClick }: { restricted: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={restricted ? "Đang giới hạn người xem" : "Tất cả được xem"}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        restricted
          ? "border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100"
          : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
      }`}
    >
      <Icon name="key" className="h-3.5 w-3.5" />
      Phân quyền
      {restricted && <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />}
    </button>
  );
}
