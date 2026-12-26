import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import {
  deleteEmployeeAvatar,
  getEmployee,
  listDepartments,
  listPositions,
  resetEmployeePassword,
  setEmployeeAccountActive,
  setEmployeePassword,
  updateEmployee,
  uploadEmployeeAvatar,
} from "@/api/personnel";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AvatarEditor } from "@/features/personnel/components/AvatarEditor";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { EmployeeDocumentsModal } from "@/features/personnel/components/EmployeeDocumentsModal";
import { EmployeeDocumentsSection } from "@/features/personnel/components/EmployeeDocumentsSection";
import {
  EmployeeFormFields,
  employeeToFormValues,
  formToEmployeePayload,
} from "@/features/personnel/components/EmployeeFormFields";
import { PasswordChecklist, PasswordInput } from "@/features/profile/ChangePasswordForm";
import { useEmployeeFormValidation } from "@/features/personnel/useEmployeeFormValidation";
import { getErrorDetail } from "@/lib/errors";
import { isStrongPassword } from "@/lib/passwordPolicy";
import type { Employee, EmployeeDocument, EmployeeFormValues } from "@/types/personnel";

/**
 * Popup sửa hồ sơ nhân viên (chỉ System Admin) - mở từ nút sửa ở bảng Hồ sơ nhân sự.
 * Dùng chung bộ trường với form Thêm mới. Không cho sửa:
 *  - Mã nhân viên: hệ thống tự sinh, là khóa tham chiếu (chấm công, đơn từ, tên đăng nhập gợi ý).
 *  - Vai trò tài khoản: quản lý riêng ở phần Tài khoản trang chi tiết.
 * Có thêm phần đặt mật khẩu mới cho tài khoản của nhân viên, không cần mật khẩu cũ.
 */
export function EmployeeEditModal({ employee: initial, onClose }: { employee: Employee; onClose: () => void }) {
  const queryClient = useQueryClient();
  // Lấy bản mới nhất (danh sách có thể đã cũ), hiển thị ngay bản từ danh sách trong lúc chờ
  const { data: employee = initial } = useQuery({
    queryKey: ["employee", initial.id],
    queryFn: () => getEmployee(initial.id),
  });
  const { data: departments = [] } = useQuery({ queryKey: ["departments"], queryFn: listDepartments });
  const { data: positions = [] } = useQuery({ queryKey: ["positions"], queryFn: listPositions });

  const [form, setForm] = useState<EmployeeFormValues>(() => employeeToFormValues(initial));
  // Hiện ngay những ô bắt buộc mà hồ sơ cũ còn thiếu
  const validation = useEmployeeFormValidation(form, { showAll: true });
  const [viewingDocument, setViewingDocument] = useState<EmployeeDocument | null>(null);

  function update<K extends keyof EmployeeFormValues>(key: K, value: EmployeeFormValues[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const mutation = useMutation({
    mutationFn: () => updateEmployee(employee.id, formToEmployeePayload(form)),
    onSuccess: (updated) => {
      queryClient.setQueryData(["employee", updated.id], updated);
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["employee-stats"] });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      onClose();
    },
    onError: (err) => validation.showServerError(getErrorDetail(err) ?? "Không lưu được hồ sơ. Vui lòng thử lại."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (mutation.isPending || !validation.check()) return;
    mutation.mutate();
  }

  return (
    <Modal
      title={`Sửa hồ sơ · ${employee.full_name || employee.employee_code}`}
      onClose={() => !mutation.isPending && onClose()}
      size="xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form="employee-edit-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}
          </Button>
        </div>
      }
    >
      <form id="employee-edit-form" noValidate onSubmit={submit} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-brand-50 px-4 py-3">
          <AvatarEditor
            fullName={employee.full_name}
            employeeId={employee.id}
            avatarVersion={employee.avatar_version}
            upload={(file) => uploadEmployeeAvatar(employee.id, file)}
            remove={() => deleteEmployeeAvatar(employee.id)}
            onChanged={() => {
              queryClient.invalidateQueries({ queryKey: ["employee", employee.id] });
              queryClient.invalidateQueries({ queryKey: ["employees"] });
              queryClient.invalidateQueries({ queryKey: ["employee-stats"] });
              queryClient.invalidateQueries({ queryKey: ["my-profile"] });
              queryClient.invalidateQueries({ queryKey: ["me"] });
            }}
          />
          <div className="text-sm">
            <p className="text-slate-500">
              Mã NV: <span className="font-semibold text-slate-800">{employee.employee_code}</span>
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
              <Icon name="lock" className="h-3.5 w-3.5" />
              Mã NV không sửa được.
            </p>
          </div>
        </div>

        <EmployeeFormFields
          form={form}
          update={update}
          departments={departments}
          positions={positions}
          disabled={mutation.isPending}
          errors={validation.errors}
          onTouch={validation.touch}
        />
      </form>

      <div className="mt-6">
        <EmployeeDocumentsSection employee={employee} canManage onViewDocument={setViewingDocument} />
      </div>

      <AdminPasswordSection employee={employee} />

      {viewingDocument && (
        <EmployeeDocumentsModal
          employee={employee}
          initialDocument={viewingDocument}
          onClose={() => setViewingDocument(null)}
        />
      )}
    </Modal>
  );
}

/** Tài khoản đăng nhập: khóa / mở khóa, đặt về mật khẩu mặc định, đặt mật khẩu mới (form thu gọn). */
function AdminPasswordSection({ employee }: { employee: Employee }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pendingAction, setConfirmAction] = useState<"lock" | "unlock" | "reset" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const active = employee.account_active === true;

  const accountMutation = useMutation({
    mutationFn: async (action: "lock" | "unlock" | "reset") => {
      if (action === "reset") return { action, password: await resetEmployeePassword(employee.id) };
      await setEmployeeAccountActive(employee.id, action === "unlock");
      return { action, password: null };
    },
    onSuccess: ({ action, password }) => {
      setConfirmAction(null);
      setActionError(null);
      setNotice(
        action === "reset"
          ? `Đã đặt về mật khẩu mặc định "${password}". Nhân viên phải đổi mật khẩu ở lần đăng nhập tới.`
          : action === "lock"
            ? "Đã khóa tài khoản. Nhân viên bị đăng xuất và không đăng nhập được nữa."
            : "Đã mở khóa tài khoản.",
      );
      queryClient.invalidateQueries({ queryKey: ["employee", employee.id] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["employee-stats"] });
    },
    onError: (err) => {
      setConfirmAction(null);
      setActionError(getErrorDetail(err) ?? "Không thực hiện được. Vui lòng thử lại.");
    },
  });
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [requireChange, setRequireChange] = useState(true);
  const [done, setDone] = useState(false);

  const mutation = useMutation({
    mutationFn: () => setEmployeePassword(employee.id, next, confirm, requireChange),
    onSuccess: () => {
      setNext("");
      setConfirm("");
      setDone(true);
    },
  });

  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = isStrongPassword(next) && next === confirm && !mutation.isPending;

  return (
    <section className="mt-6 rounded-xl border border-slate-200">
      <div className="flex items-center gap-2 px-4 py-3">
        <Icon name="key" className="h-4 w-4 text-brand-700" />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            Tài khoản đăng nhập
            {employee.account_active !== null && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  active ? "bg-brand-50 text-brand-700" : "bg-red-50 text-red-600"
                }`}
              >
                {active ? "Đang hoạt động" : "Đã khóa"}
              </span>
            )}
          </h3>
          <p className="truncate text-xs text-slate-400">
            {employee.user_id !== null ? employee.username : "Chưa có tài khoản - tạo ở trang chi tiết nhân viên"}
          </p>
        </div>
        {employee.user_id !== null && (
          <>
            <Button
              type="button"
              variant="ghost"
              className={`py-1.5 ${active ? "!text-red-600 hover:!bg-red-50" : ""}`}
              onClick={() => {
                setNotice(null);
                setActionError(null);
                setConfirmAction(active ? "lock" : "unlock");
              }}
            >
              <Icon name="lock" className="h-4 w-4" />
              {active ? "Khóa" : "Mở khóa"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="py-1.5"
              onClick={() => {
                setNotice(null);
                setActionError(null);
                setConfirmAction("reset");
              }}
            >
              <Icon name="refresh" className="h-4 w-4" />
              Mật khẩu mặc định
            </Button>
          </>
        )}
        {employee.user_id !== null && (
          <Button
            type="button"
            variant={open ? "ghost" : "secondary"}
            className="py-1.5"
            onClick={() => {
              setOpen((v) => !v);
              setDone(false);
              mutation.reset();
            }}
          >
            {open ? "Đóng" : "Đặt mật khẩu mới"}
          </Button>
        )}
      </div>

      {(notice || actionError) && (
        <p
          className={`mx-4 mb-3 rounded-lg px-3 py-2 text-sm ${actionError ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}
        >
          {actionError ?? notice}
        </p>
      )}
      {pendingAction && (
        <ConfirmDialog
          title={
            pendingAction === "lock"
              ? "Khóa tài khoản?"
              : pendingAction === "unlock"
                ? "Mở khóa tài khoản?"
                : "Đặt về mật khẩu mặc định?"
          }
          message={
            pendingAction === "lock"
              ? `${employee.full_name} sẽ bị đăng xuất ngay và không đăng nhập được cho tới khi mở khóa.`
              : pendingAction === "unlock"
                ? `${employee.full_name} sẽ đăng nhập lại được bằng mật khẩu hiện tại.`
                : `Mật khẩu của ${employee.full_name} được đặt về mật khẩu mặc định, nhân viên phải đổi ở lần đăng nhập tới.`
          }
          confirmLabel={pendingAction === "lock" ? "Khóa" : pendingAction === "unlock" ? "Mở khóa" : "Đặt lại"}
          tone={pendingAction === "lock" ? "danger" : "brand"}
          icon={pendingAction === "reset" ? "refresh" : "lock"}
          loading={accountMutation.isPending}
          onConfirm={() => accountMutation.mutate(pendingAction)}
          onCancel={() => setConfirmAction(null)}
        />
      )}
      {open && (
        <form
          className="space-y-4 border-t border-slate-100 px-4 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) {
              setDone(false);
              mutation.mutate();
            }
          }}
          noValidate
        >
          <p className="text-xs text-slate-500">Quản trị viên đặt mật khẩu mới, không cần mật khẩu cũ của nhân viên.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PasswordInput
              label="Mật khẩu mới"
              value={next}
              onChange={(v) => {
                setNext(v);
                setDone(false);
              }}
              autoComplete="new-password"
            />
            <div>
              <PasswordInput
                label="Nhập lại mật khẩu mới"
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
                invalid={mismatch}
              />
              {mismatch && <p className="mt-1.5 text-xs text-red-600">Mật khẩu nhập lại không khớp.</p>}
            </div>
          </div>
          <PasswordChecklist value={next} />
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={requireChange}
              onChange={(e) => setRequireChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
            />
            Bắt buộc nhân viên đổi mật khẩu ở lần đăng nhập tới (khuyến nghị)
          </label>

          {mutation.isError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {getErrorDetail(mutation.error) ?? "Không đặt được mật khẩu. Vui lòng thử lại."}
            </p>
          )}
          {done && (
            <p className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">
              <Icon name="check" className="h-4 w-4" />
              Đã đặt mật khẩu mới. Gửi mật khẩu này cho nhân viên qua kênh an toàn.
            </p>
          )}
          <Button type="submit" disabled={!canSubmit}>
            {mutation.isPending ? "Đang lưu..." : "Đặt mật khẩu"}
          </Button>
        </form>
      )}
    </section>
  );
}
