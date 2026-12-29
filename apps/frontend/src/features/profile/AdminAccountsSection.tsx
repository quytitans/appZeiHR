import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";

import {
  createAdminAccount,
  deleteAdminAccount,
  listAdminAccounts,
  updateAdminAccount,
  type AdminAccount,
} from "@/api/adminAccounts";
import { ActionMenu, type ActionItem } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { PasswordChecklist, PasswordInput } from "@/features/profile/ChangePasswordForm";
import { getErrorDetail } from "@/lib/errors";
import { isStrongPassword } from "@/lib/passwordPolicy";
import { toast } from "@/lib/toast";

const QUERY_KEY = ["admin-accounts"];
// Khớp USERNAME ở backend (app/modules/users/schemas.py)
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;

/** Thêm admin, hoặc sửa tên / đặt lại mật khẩu của admin có sẵn */
function AdminFormModal({ account, onClose }: { account: AdminAccount | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const formId = useId();
  const [username, setUsername] = useState(account?.username ?? "");
  const [password, setPassword] = useState("");

  const name = username.trim();
  const nameInvalid = name.length > 0 && !USERNAME_PATTERN.test(name);
  const nameChanged = name !== account?.username;
  const canSubmit =
    USERNAME_PATTERN.test(name) &&
    (account ? (nameChanged || password !== "") && (password === "" || isStrongPassword(password)) : isStrongPassword(password));

  const mutation = useMutation({
    mutationFn: () =>
      account
        ? updateAdminAccount(account.id, {
            ...(nameChanged && { username: name }),
            ...(password && { password }),
          })
        : createAdminAccount(name, password),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(account ? `Đã lưu tài khoản ${saved.username}` : `Đã thêm admin ${saved.username}`);
      onClose();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (canSubmit && !mutation.isPending) mutation.mutate();
  }

  return (
    <Modal
      title={account ? `Sửa admin ${account.username}` : "Thêm admin"}
      onClose={() => !mutation.isPending && onClose()}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form={formId} disabled={!canSubmit || mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : account ? "Lưu" : "Thêm admin"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor={`${formId}-username`} className="mb-1.5 block text-sm font-medium text-slate-700">
            Tên tài khoản
          </label>
          <input
            id={`${formId}-username`}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={50}
            autoFocus={!account}
            aria-invalid={nameInvalid}
            className={`w-full rounded-lg border px-3 py-2.5 text-sm focus:outline-none focus:ring-2 ${
              nameInvalid
                ? "border-red-300 focus:border-red-500 focus:ring-red-500/30"
                : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
            }`}
          />
          <p className={`mt-1.5 text-xs ${nameInvalid ? "text-red-600" : "text-slate-500"}`}>
            Từ 3 ký tự, chỉ gồm chữ không dấu, số và các dấu . _ -
          </p>
        </div>
        <PasswordInput
          label={account ? "Mật khẩu mới (để trống nếu không đổi)" : "Mật khẩu ban đầu"}
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        {(!account || password) && <PasswordChecklist value={password} />}
        <p className="text-xs text-slate-500">Người dùng tài khoản này phải tự đổi mật khẩu ở lần đăng nhập tới.</p>
        {mutation.isError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {getErrorDetail(mutation.error) ?? "Không lưu được tài khoản. Vui lòng thử lại."}
          </p>
        )}
      </form>
    </Modal>
  );
}

/** Mục "Quản lý admin" trong Trang cá nhân, chỉ admin chính thấy (API cũng chỉ nhận admin chính) */
export function AdminAccountsSection() {
  const queryClient = useQueryClient();
  const { data: accounts, isLoading, isError, refetch } = useQuery({ queryKey: QUERY_KEY, queryFn: listAdminAccounts });
  const [form, setForm] = useState<{ account: AdminAccount | null } | null>(null);
  const [locking, setLocking] = useState<AdminAccount | null>(null);
  const [deleting, setDeleting] = useState<AdminAccount | null>(null);

  const activeMutation = useMutation({
    mutationFn: (account: AdminAccount) => updateAdminAccount(account.id, { is_active: !account.is_active }),
    onSuccess: (saved) => {
      toast.success(saved.is_active ? `Đã mở khóa ${saved.username}` : `Đã khóa ${saved.username}`);
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không đổi được trạng thái tài khoản"),
    onSettled: () => {
      setLocking(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (account: AdminAccount) => deleteAdminAccount(account.id),
    onSuccess: (_, account) => toast.success(`Đã xóa admin ${account.username}`),
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không xóa được tài khoản"),
    onSettled: () => {
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  const actionsOf = (account: AdminAccount): ActionItem[] => [
    { icon: "edit", label: "Sửa / đặt lại mật khẩu", onClick: () => setForm({ account }) },
    {
      icon: account.is_active ? "lock" : "key",
      label: account.is_active ? "Khóa tài khoản" : "Mở khóa",
      onClick: () => setLocking(account),
    },
    { icon: "trash", label: "Xóa", danger: true, onClick: () => setDeleting(account) },
  ];

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name="shield" className="h-4 w-4" />
        </span>
        <h2 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
          Quản lý admin {accounts && <span className="font-normal text-slate-400">({accounts.length})</span>}
        </h2>
        <Button type="button" onClick={() => setForm({ account: null })} className="shrink-0 sm:py-1.5">
          <Icon name="plus" className="h-4 w-4" />
          Thêm admin
        </Button>
      </div>

      <p className="px-5 pt-3 text-xs text-slate-500">
        Các admin này có đủ quyền như bạn, trừ việc quản lý admin. Chỉ tài khoản của bạn thấy mục này.
      </p>

      {isLoading && <p className="px-5 py-6 text-center text-sm text-slate-400">Đang tải danh sách admin...</p>}
      {isError && (
        <div className="px-5 py-6 text-center text-sm text-red-600">
          Không tải được danh sách admin.{" "}
          <button type="button" onClick={() => refetch()} className="font-medium underline">
            Thử lại
          </button>
        </div>
      )}
      {accounts?.length === 0 && <p className="px-5 py-6 text-center text-sm text-slate-400">Chưa có admin nào khác.</p>}

      {!!accounts?.length && (
        <ul className="divide-y divide-slate-100 px-5 py-1">
          {accounts.map((account) => (
            <li key={account.id} className="flex min-h-[3.5rem] items-center gap-3 py-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`break-all text-sm font-medium ${account.is_active ? "text-slate-800" : "text-slate-400"}`}>
                  {account.username}
                </span>
                {!account.is_active && (
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">Đang khóa</span>
                )}
                {account.must_change_password && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                    Chờ đổi mật khẩu
                  </span>
                )}
              </div>
              <div className="hidden shrink-0 gap-1 sm:flex">
                {actionsOf(account).map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    title={action.label}
                    aria-label={`${action.label}: ${account.username}`}
                    className={`rounded-lg p-2.5 text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      action.danger ? "hover:bg-red-50 hover:text-red-600" : "hover:bg-brand-50 hover:text-brand-700"
                    }`}
                  >
                    <Icon name={action.icon} className="h-4 w-4" />
                  </button>
                ))}
              </div>
              <ActionMenu title={account.username} items={actionsOf(account)} className="-mr-2 sm:hidden" />
            </li>
          ))}
        </ul>
      )}

      {form && <AdminFormModal account={form.account} onClose={() => setForm(null)} />}
      {locking && (
        <ConfirmDialog
          title={locking.is_active ? `Khóa ${locking.username}?` : `Mở khóa ${locking.username}?`}
          message={
            locking.is_active
              ? "Tài khoản bị đăng xuất ngay và không đăng nhập được cho tới khi bạn mở khóa."
              : "Tài khoản đăng nhập lại được với đủ quyền admin."
          }
          icon={locking.is_active ? "lock" : "key"}
          confirmLabel={locking.is_active ? "Khóa" : "Mở khóa"}
          loading={activeMutation.isPending}
          onConfirm={() => activeMutation.mutate(locking)}
          onCancel={() => setLocking(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa admin ${deleting.username}?`}
          message="Tài khoản bị xóa hẳn, không khôi phục được. Tài liệu, đề thi người này đã tạo vẫn còn. Chỉ muốn tạm ngưng thì dùng Khóa."
          confirmLabel="Xóa"
          confirmPhrase="xóa"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
