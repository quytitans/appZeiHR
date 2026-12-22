import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";

import { listDepartments, updateEmployee } from "@/api/personnel";
import { Icon } from "@/components/ui/Icon";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { EmployeeDocumentsLink } from "@/features/personnel/components/EmployeeDocumentsLink";
import { StatusBadge } from "@/features/personnel/components/StatusBadge";
import { getErrorDetail } from "@/lib/errors";
import { STATUS_LABELS, type Employee, type EmployeeStatus, type SortBy, type SortDir } from "@/types/personnel";

interface EmployeeTableProps {
  employees: Employee[];
  sortBy: SortBy;
  sortDir: SortDir;
  onSortChange: (sortBy: SortBy) => void;
  onViewDocuments: (employee: Employee) => void;
  /** Chỉ admin: hiện cột Thao tác, sửa thông tin ngay trên dòng */
  canEdit: boolean;
  onSaved?: (employee: Employee) => void;
}

interface RowDraft {
  id: number;
  full_name: string;
  company_email: string;
  phone: string;
  department_id: string;
  status: EmployeeStatus;
}

const thClass = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500";
const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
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

function toDraft(employee: Employee): RowDraft {
  return {
    id: employee.id,
    full_name: employee.full_name,
    company_email: employee.company_email ?? "",
    phone: employee.phone ?? "",
    department_id: employee.department_id ? String(employee.department_id) : "",
    status: employee.status,
  };
}

export function EmployeeTable({
  employees,
  sortBy,
  sortDir,
  onSortChange,
  onViewDocuments,
  canEdit,
  onSaved,
}: EmployeeTableProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<RowDraft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: listDepartments,
    enabled: canEdit,
  });

  const mutation = useMutation({
    // Chỉ gửi các cột sửa được trên dòng; backend giữ nguyên các trường khác
    mutationFn: (d: RowDraft) =>
      updateEmployee(d.id, {
        full_name: d.full_name.trim(),
        company_email: d.company_email.trim() || null,
        phone: d.phone.trim() || null,
        department_id: d.department_id ? Number(d.department_id) : null,
        status: d.status,
      }),
    onSuccess: (updated) => {
      setDraft(null);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.setQueryData(["employee", updated.id], updated);
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      onSaved?.(updated);
    },
    onError: (err) => setError(getErrorDetail(err) ?? "Không lưu được thông tin nhân viên. Vui lòng thử lại."),
  });

  function patch(values: Partial<RowDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...values } : prev));
    setError(null);
  }

  function save() {
    if (!draft || mutation.isPending) return;
    if (!draft.full_name.trim()) {
      setError("Họ tên không được để trống.");
      return;
    }
    mutation.mutate(draft);
  }

  function cancel() {
    if (mutation.isPending) return;
    setDraft(null);
    setError(null);
  }

  function keys(e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (e.key === "Escape") cancel();
    if (e.key === "Enter" && e.currentTarget.tagName === "INPUT") {
      e.preventDefault();
      save();
    }
  }

  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-brand-50/70">
            <th className="px-4 py-3 font-medium" />
            <th className="px-4 py-3">
              <SortHeader label="Họ tên" field="full_name" sortBy={sortBy} sortDir={sortDir} onSortChange={onSortChange} />
            </th>
            <th className={thClass}>Mã NV</th>
            <th className={thClass}>Email</th>
            <th className={thClass}>Điện thoại</th>
            <th className={thClass}>Phòng ban</th>
            <th className={thClass}>Trạng thái</th>
            <th className={thClass}>Tài liệu</th>
            {canEdit && <th className={`${thClass} w-24`}>Thao tác</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {employees.map((employee) => {
            const editing = draft?.id === employee.id ? draft : null;
            if (editing) {
              return (
                <tr key={employee.id} className="bg-brand-50/40 align-top">
                  <td className="px-4 py-2.5">
                    <EmployeeAvatar fullName={employee.full_name} />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      value={editing.full_name}
                      onChange={(e) => patch({ full_name: e.target.value })}
                      onKeyDown={keys}
                      maxLength={255}
                      autoFocus
                      aria-label="Họ tên"
                      className={`${inputClass} font-medium`}
                    />
                    {error && (
                      <p role="alert" className="mt-1 text-xs text-red-600">
                        {error}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-2.5 pt-4 text-slate-500" title="Mã nhân viên do hệ thống cấp, không sửa được">
                    {employee.employee_code}
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="email"
                      value={editing.company_email}
                      onChange={(e) => patch({ company_email: e.target.value })}
                      onKeyDown={keys}
                      aria-label="Email công ty"
                      className={inputClass}
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="tel"
                      value={editing.phone}
                      onChange={(e) => patch({ phone: e.target.value })}
                      onKeyDown={keys}
                      aria-label="Điện thoại"
                      className={`${inputClass} w-32`}
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={editing.department_id}
                      onChange={(e) => patch({ department_id: e.target.value })}
                      onKeyDown={keys}
                      aria-label="Phòng ban"
                      className={inputClass}
                    >
                      <option value="">— Chưa có —</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={editing.status}
                      onChange={(e) => patch({ status: e.target.value as EmployeeStatus })}
                      onKeyDown={keys}
                      aria-label="Trạng thái"
                      className={inputClass}
                    >
                      {(Object.keys(STATUS_LABELS) as EmployeeStatus[]).map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5 pt-4">
                    <EmployeeDocumentsLink employee={employee} onView={onViewDocuments} />
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={save}
                        disabled={mutation.isPending}
                        title="Lưu"
                        aria-label={`Lưu thông tin ${employee.full_name}`}
                        className={`${iconButton} bg-brand-700 text-white hover:bg-brand-800`}
                      >
                        <Icon
                          name={mutation.isPending ? "spinner" : "check"}
                          className={`h-4 w-4 ${mutation.isPending ? "animate-spin" : ""}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={cancel}
                        disabled={mutation.isPending}
                        title="Hủy"
                        aria-label="Hủy thay đổi"
                        className={`${iconButton} text-slate-400 hover:bg-slate-100 hover:text-slate-600`}
                      >
                        <Icon name="close" className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            }
            return (
              <tr key={employee.id} className="hover:bg-slate-50/80">
                <td className="px-4 py-3">
                  <EmployeeAvatar fullName={employee.full_name} />
                </td>
                <td className="px-4 py-3 font-medium">
                  <Link to={`/personnel/${employee.id}`} className="text-brand-700 hover:text-brand-800 hover:underline">
                    {employee.full_name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-slate-500">{employee.employee_code}</td>
                <td className="px-4 py-3 text-slate-500">{employee.company_email ?? "—"}</td>
                <td className="px-4 py-3 text-slate-500">{employee.phone ?? "—"}</td>
                <td className="px-4 py-3 text-slate-500">{employee.department?.name ?? "—"}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={employee.status} />
                </td>
                <td className="px-4 py-3">
                  <EmployeeDocumentsLink employee={employee} onView={onViewDocuments} />
                </td>
                {canEdit && (
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(toDraft(employee));
                        setError(null);
                      }}
                      disabled={!!draft}
                      title="Sửa trên dòng"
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
