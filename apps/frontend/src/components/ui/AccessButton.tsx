import { Icon } from "@/components/ui/Icon";

interface AccessButtonProps {
  restricted: boolean;
  /** Bị chặn hoàn toàn (nút "Chặn tất cả" trong popup Phân quyền) - ưu tiên hiển thị hơn restricted */
  blocked?: boolean;
  onClick: () => void;
}

/** Nút "Phân quyền" trên thẻ đối tượng; tô đỏ khi đang bị chặn hoàn toàn, tô nhạt khi chỉ giới hạn. */
export function AccessButton({ restricted, blocked = false, onClick }: AccessButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={blocked ? "Đang chặn với mọi người (trừ Quản trị hệ thống)" : restricted ? "Đang giới hạn người xem" : "Tất cả được xem"}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        blocked
          ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
          : restricted
            ? "border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100"
            : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
      }`}
    >
      <Icon name={blocked ? "lock" : "key"} className="h-3.5 w-3.5" />
      Phân quyền
      {blocked ? (
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
      ) : (
        restricted && <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
      )}
    </button>
  );
}
