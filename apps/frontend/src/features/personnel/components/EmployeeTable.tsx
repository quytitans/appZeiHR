
import { Icon } from "@/components/ui/Icon";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { EmployeeNameLink } from "@/features/personnel/components/EmployeeNameLink";
import { LevelBadge } from "@/features/personnel/components/LevelBadge";
import { StatusBadge } from "@/features/personnel/components/StatusBadge";
import { SORT_LABELS, type Employee, type SortBy, type SortDir } from "@/types/personnel";

interface EmployeeTableProps {
  employees: Employee[];
  sortBy: SortBy;
  sortDir: SortDir;
  onSortChange: (sortBy: SortBy) => void;
  /** Chỉ admin: hiện cột Thao tác, nút sửa mở popup sửa hồ sơ */
  canEdit: boolean;
  /** Quyền "Xem chi tiết hồ sơ" (GET /personnel/permissions) */
  canViewDetail: boolean;
  onEdit?: (employee: Employee) => void;
}

const thClass = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500";
// Bảng desktop không hiện cột Tài liệu (thẻ mobile, trang chi tiết, xuất Excel... vẫn giữ)
const TABLE_COLUMNS = (Object.keys(SORT_LABELS) as SortBy[]).filter((field) => field !== "document_count");
const iconButton =
  "rounded-md p-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-30";

function SortHeader({
  label,
  field,
  sortBy,
  sortDir,
  onSortChange,
}: {
  label: string;
  field: SortBy;
  sortBy: SortBy;
  sortDir: SortDir;
  onSortChange: (field: SortBy) => void;
}) {
  const active = sortBy === field;
  return (
    <button
      type="button"
      onClick={() => onSortChange(field)}
      className={`inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide ${
        active ? "text-brand-700" : "text-slate-500"
      }`}
    >
      {label}
      <Icon
        name="sort"
        className={`h-3.5 w-3.5 transition-transform ${active && sortDir === "desc" ? "rotate-180" : ""}`}
      />
    </button>
  );
}

export function EmployeeTable({
  employees,
  sortBy,
  sortDir,
  onSortChange,
  canEdit,
  canViewDetail,
  onEdit,
}: EmployeeTableProps) {
  return (
    <div className="hidden overflow-x-auto lg:block">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-brand-50/70">
            <th className="px-4 py-3 font-medium" />
            {TABLE_COLUMNS.map((field) => (
              <th key={field} className="px-4 py-3">
                <SortHeader
                  label={SORT_LABELS[field]!}
                  field={field}
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSortChange={onSortChange}
                />
              </th>
            ))}
            {canEdit && <th className={`${thClass} w-24`}>Thao tác</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {employees.map((employee) => {
            return (
              <tr key={employee.id} className="hover:bg-slate-50/80">
                <td className="px-4 py-3">
                  <EmployeeAvatar fullName={employee.full_name} employeeId={employee.id} avatarVersion={employee.avatar_version} />
                </td>
                <td className="px-4 py-3 font-medium">
                  <EmployeeNameLink employeeId={employee.id} fullName={employee.full_name} canView={canViewDetail} />
                </td>
                <td className="px-4 py-3 text-slate-500">{employee.employee_code}</td>
                <td className="px-4 py-3 text-slate-500">{employee.position?.title ?? "—"}</td>
                <td className="px-4 py-3 text-slate-500">
                  {employee.position ? <LevelBadge level={employee.position.level} /> : "—"}
                </td>
                <td className="px-4 py-3 text-slate-500">{employee.phone ?? "—"}</td>
                <td className="px-4 py-3 text-slate-500">{employee.department?.name ?? "—"}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={employee.status} probationOverdue={employee.probation_overdue} />
                </td>
                {canEdit && (
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      onClick={() => onEdit?.(employee)}
                      title="Sửa hồ sơ"
                      aria-label={`Sửa thông tin ${employee.full_name}`}
                      className={`${iconButton} text-slate-400 hover:bg-brand-50 hover:text-brand-700`}
                    >
                      <Icon name="edit" className="h-4 w-4" />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
