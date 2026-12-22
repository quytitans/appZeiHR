import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";

import { changePassword } from "@/api/auth";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { getErrorDetail } from "@/lib/errors";
import { isStrongPassword, PASSWORD_RULES } from "@/lib/passwordPolicy";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";

const inputClass =
  "w-full rounded-lg border border-slate-300 py-2.5 pl-3 pr-10 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

export function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          maxLength={72}
          className={`${inputClass} ${invalid ? "border-red-300 focus:border-red-500 focus:ring-red-500/30" : ""}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-brand-700"
          aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          title={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        >
          <Icon name="eye" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Checklist chính sách mật khẩu, tích dần khi gõ */
export function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(value);
        return (
          <li key={rule.label} className={`flex items-center gap-1.5 ${ok ? "text-brand-700" : "text-slate-400"}`}>
            <Icon name={ok ? "check" : "close"} className="h-3.5 w-3.5 shrink-0" />
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Đổi mật khẩu: mật khẩu hiện tại + mật khẩu mới 2 lần. Checklist chính sách hiện trực tiếp khi gõ;
 * backend kiểm tra lại toàn bộ. Dùng ở Trang cá nhân và màn bắt buộc đổi mật khẩu lần đầu.
 */
export function ChangePasswordForm({ onSuccess, submitLabel = "Đổi mật khẩu" }: { onSuccess?: () => void; submitLabel?: string }) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const mutation = useMutation({
    mutationFn: () => changePassword(current, next, confirm),
    onSuccess: () => {
      const { user, token, setAuth } = useAuthStore.getState();
      if (user && token) setAuth(token, { ...user, must_change_password: false });
      queryClient.invalidateQueries({ queryKey: ["me"] });
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Đổi mật khẩu thành công. Lần đăng nhập sau dùng mật khẩu mới.");
      onSuccess?.();
    },
  });

  const mismatch = confirm.length > 0 && confirm !== next;
  const sameAsCurrent = next.length > 0 && next === current;
  const canSubmit = current.length > 0 && isStrongPassword(next) && next === confirm && !sameAsCurrent;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit || mutation.isPending) return;
    mutation.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <PasswordInput
        label="Mật khẩu hiện tại"
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
      />
      <PasswordInput label="Mật khẩu mới" value={next} onChange={setNext} autoComplete="new-password" />
      <PasswordChecklist value={next} />
      {sameAsCurrent && <p className="text-xs text-red-600">Mật khẩu mới phải khác mật khẩu hiện tại.</p>}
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

      {mutation.isError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorDetail(mutation.error) ?? "Không đổi được mật khẩu. Vui lòng thử lại."}
        </p>
      )}

      <Button type="submit" disabled={!canSubmit || mutation.isPending} className="w-full sm:w-auto">
        {mutation.isPending ? "Đang lưu..." : submitLabel}
      </Button>
    </form>
  );
}
