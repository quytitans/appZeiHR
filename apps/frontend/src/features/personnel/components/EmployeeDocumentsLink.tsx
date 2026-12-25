import { Icon } from "@/components/ui/Icon";
import type { Employee } from "@/types/personnel";

interface EmployeeDocumentsLinkProps {
  employee: Employee;
  onView: (employee: Employee) => void;
  /** false = không có quyền "Xem file đính kèm": chỉ hiện số lượng, không mở được */
  canView?: boolean;
}

export function EmployeeDocumentsLink({ employee, onView, canView = true }: EmployeeDocumentsLinkProps) {
  const count = employee.document_count;
  if (count === 0) {
    return <span className="text-sm text-slate-300">—</span>;
  }
  if (!canView) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-slate-400" title="Bạn không được phân quyền xem file đính kèm">
        <Icon name="lock" className="h-3.5 w-3.5" />
        {count} tài liệu
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onView(employee)}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
    >
      <Icon name="file-pdf" className="h-4 w-4" />
      <span>
        <span className="max-sm:hidden">Xem </span>tài liệu ({count})
      </span>
    </button>
  );
}
