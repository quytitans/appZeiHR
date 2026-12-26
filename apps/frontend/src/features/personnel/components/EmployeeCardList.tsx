import { EmployeeDocumentsLink } from "@/features/personnel/components/EmployeeDocumentsLink";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { EmployeeNameLink } from "@/features/personnel/components/EmployeeNameLink";
import { LevelBadge } from "@/features/personnel/components/LevelBadge";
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
    <div className="divide-y divide-slate-100 lg:hidden">
      {employees.map((employee) => (
        <div key={employee.id} className="flex gap-3 px-3 py-3 sm:px-4">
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
                <p className="truncate text-xs text-slate-500">{employee.employee_code}</p>
              </div>
              <span className="shrink-0 whitespace-nowrap">
                <StatusBadge status={employee.status} probationOverdue={employee.probation_overdue} />
              </span>
            </div>
            {(employee.position || employee.level) && (
              <div className="mt-0.5 flex items-center gap-2">
                {employee.position && <p className="truncate text-xs font-medium text-slate-700">{employee.position.title}</p>}
                {employee.level && <LevelBadge level={employee.level} />}
              </div>
            )}
            {employee.department?.name && <p className="mt-0.5 truncate text-xs text-slate-500">{employee.department.name}</p>}
            <div className="mt-1 flex min-h-[2.25rem] flex-wrap items-center gap-x-4">
              {employee.phone && (
                <a
                  href={`tel:${employee.phone}`}
                  className="inline-flex min-h-[2.25rem] items-center text-sm font-medium text-brand-700 active:underline"
                >
                  {employee.phone}
                </a>
              )}
              {employee.document_count > 0 && (
                <EmployeeDocumentsLink employee={employee} onView={onViewDocuments} canView={canViewFiles} />
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEdit?.(employee)}
                  className="ml-auto inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg px-2 text-sm font-medium text-brand-700 hover:bg-brand-50"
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
