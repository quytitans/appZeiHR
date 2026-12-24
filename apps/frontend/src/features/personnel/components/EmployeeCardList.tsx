import { EmployeeDocumentsLink } from "@/features/personnel/components/EmployeeDocumentsLink";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { EmployeeNameLink } from "@/features/personnel/components/EmployeeNameLink";
import { StatusBadge } from "@/features/personnel/components/StatusBadge";
import { Icon } from "@/components/ui/Icon";
import type { Employee } from "@/types/personnel";

interface EmployeeCardListProps {
  employees: Employee[];
  onViewDocuments: (employee: Employee) => void;
  canViewDetail: boolean;
  canViewFiles: boolean;
  canEdit?: boolean;
  onEdit?: (employee: Employee) => void;
}

export function EmployeeCardList({
  employees,
  onViewDocuments,
  canViewDetail,
  canViewFiles,
  canEdit = false,
  onEdit,
}: EmployeeCardListProps) {
  return (
    <div className="divide-y divide-slate-100 md:hidden">
      {employees.map((employee) => (
        <div key={employee.id} className="flex gap-3 px-4 py-3.5">
          <EmployeeAvatar
            fullName={employee.full_name}
            sizeRem={2.5}
            employeeId={employee.id}
            avatarVersion={employee.avatar_version}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <EmployeeNameLink
                  employeeId={employee.id}
                  fullName={employee.full_name}
                  canView={canViewDetail}
                  className="block truncate text-sm font-semibold"
                />
                <p className="text-xs text-slate-500">
                  {[employee.employee_code, employee.position?.title].filter(Boolean).join(" · ")}
                </p>
              </div>
              <StatusBadge status={employee.status} probationOverdue={employee.probation_overdue} />
            </div>
            <dl className="mt-2 space-y-1 text-xs text-slate-500">
              {employee.phone && <dd>{employee.phone}</dd>}
              {employee.department?.name && <dd>{employee.department.name}</dd>}
            </dl>
            <div className="mt-2 flex items-center justify-between gap-2">
              <EmployeeDocumentsLink employee={employee} onView={onViewDocuments} canView={canViewFiles} />
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEdit?.(employee)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
                >
                  <Icon name="edit" className="h-3.5 w-3.5" />
                  Sửa
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
