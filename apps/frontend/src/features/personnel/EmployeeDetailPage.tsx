import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { isAxiosError } from "axios";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { getEmployee, getPersonnelPermissions, listDepartments, listPositions, updateEmployee } from "@/api/personnel";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmployeeAccountSection } from "@/features/personnel/components/EmployeeAccountSection";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { EmployeeDocumentsModal } from "@/features/personnel/components/EmployeeDocumentsModal";
import { EmployeeDocumentsSection } from "@/features/personnel/components/EmployeeDocumentsSection";
import {
  EMPTY_EMPLOYEE_FORM,
  EmployeeFormFields,
  employeeToFormValues,
  formToEmployeeUpdatePayload,
  validateEmployeeForm,
} from "@/features/personnel/components/EmployeeFormFields";
import { StatusBadge } from "@/features/personnel/components/StatusBadge";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";
import type { EmployeeDocument, EmployeeFormValues } from "@/types/personnel";

const MANAGE_ROLES = ["hr_admin", "system_admin"];

const EMPTY_FORM = EMPTY_EMPLOYEE_FORM;
const toFormValues = employeeToFormValues;

export function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const employeeId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canManage = !!user && MANAGE_ROLES.includes(user.role);
  // Sửa thông tin nhân sự: chỉ admin. HR (canManage) vẫn quản lý tài liệu, tài khoản.
  const canEdit = !!user && ACCESS_ADMIN_ROLES.includes(user.role);

  const [form, setForm] = useState<EmployeeFormValues>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [viewingDocument, setViewingDocument] = useState<EmployeeDocument | null>(null);

  const {
    data: employee,
    isLoading,
    isError,
    error: loadError,
  } = useQuery({
    queryKey: ["employee", employeeId],
    queryFn: () => getEmployee(employeeId),
    enabled: !!user && Number.isFinite(employeeId),
    retry: (count, err) => !isAxiosError(err) || (err.response?.status ?? 500) >= 500 ? count < 2 : false,
  });
  const forbidden = isAxiosError(loadError) && loadError.response?.status === 403;
  const { data: perms } = useQuery({ queryKey: ["personnel-permissions"], queryFn: getPersonnelPermissions, enabled: !!user });
  const isOwnRecord = !!employee && employee.user_id === user?.id;
  const canSeeFiles = !!perms?.can_view_files || isOwnRecord;

  const { data: departments = [] } = useQuery({ queryKey: ["departments"], queryFn: listDepartments });
  const { data: positions = [] } = useQuery({ queryKey: ["positions"], queryFn: listPositions });

  // Đồng bộ form với dữ liệu mới nhất mỗi khi employee được (re)fetch thành công.
  useEffect(() => {
    if (employee) setForm(toFormValues(employee));
  }, [employee]);

  function update<K extends keyof EmployeeFormValues>(key: K, value: EmployeeFormValues[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const mutation = useMutation({
    mutationFn: () =>
      updateEmployee(employeeId, formToEmployeeUpdatePayload(form, !!employee?.user_id)),
    onSuccess: (updated) => {
      queryClient.setQueryData(["employee", employeeId], updated);
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["employee-stats"] });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      queryClient.invalidateQueries({ queryKey: ["employee-options"] });
      setSavedAt(Date.now());
      setError(null);
    },
    onError: (err) => {
      setError(getErrorDetail(err) ?? "Không thể lưu thay đổi. Vui lòng thử lại.");
      setSavedAt(null);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavedAt(null);
    const invalid = validateEmployeeForm(form);
    if (invalid) {
      setError(invalid);
      return;
    }
    mutation.mutate();
  }

  function handleBack() {
    // navigate(-1) quay lại đúng URL trước đó (kèm query string search/page/sort đã lưu
    // trong PersonnelPage), giữ nguyên trạng thái danh sách thay vì reset về mặc định.
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/personnel");
    }
  }

  if (!user) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <h1 className="text-xl font-bold text-slate-900">Cần đăng nhập</h1>
          <Link to="/login">
            <Button className="mt-6">Đăng nhập</Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  if (!Number.isFinite(employeeId)) {
    return (
      <PageShell>
        <p className="px-4 py-10 text-center text-sm text-red-600">Mã nhân viên không hợp lệ.</p>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={handleBack}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          Quay lại danh sách
        </button>

        {isLoading && <p className="py-10 text-center text-sm text-slate-400">Đang tải hồ sơ...</p>}
        {isError &&
          (forbidden ? (
            <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                <Icon name="lock" className="h-6 w-6" />
              </span>
              <p className="mt-4 font-semibold text-slate-900">Bạn chưa được phân quyền xem chi tiết hồ sơ</p>
              <p className="mt-1 text-sm text-slate-500">Liên hệ Quản trị hệ thống nếu bạn cần quyền này.</p>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-red-600">
              Không tải được hồ sơ nhân viên. Nhân viên có thể không tồn tại.
            </p>
          ))}

        {employee && (
          <>
            <div className="mb-6 flex items-center gap-4">
              <EmployeeAvatar
                fullName={employee.full_name}
                sizeRem={3.5}
                employeeId={employee.id}
                avatarVersion={employee.avatar_version}
              />
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl font-bold text-slate-900">{employee.full_name}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                  <span>{employee.employee_code}</span>
                  <StatusBadge status={employee.status} />
                </div>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              {!canEdit && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
                  Bạn chỉ có quyền xem thông tin này. Chỉ Quản trị hệ thống được chỉnh sửa hồ sơ nhân sự.
                </p>
              )}
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
              {savedAt && !error && (
                <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">
                  Đã lưu thay đổi lúc {new Date(savedAt).toLocaleTimeString("vi-VN")}.
                </p>
              )}

              <EmployeeFormFields
                form={form}
                update={update}
                departments={departments}
                positions={positions}
                disabled={!canEdit}
                employeeId={employeeId}
                lockCompanyEmail={!!employee?.user_id}
              />

              {canEdit && (
                <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                  <Button type="submit" disabled={mutation.isPending}>
                    {mutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}
                  </Button>
                </div>
              )}
            </form>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <EmployeeAccountSection employee={employee} canManage={canManage} />
            </div>

            {canSeeFiles && (
              <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <EmployeeDocumentsSection
                  employee={employee}
                  canManage={canManage && !!perms?.can_view_files}
                  onViewDocument={setViewingDocument}
                />
              </div>
            )}
          </>
        )}
      </div>

      {viewingDocument && employee && (
        <EmployeeDocumentsModal
          employee={employee}
          initialDocument={viewingDocument}
          onClose={() => setViewingDocument(null)}
        />
      )}
    </PageShell>
  );
}
