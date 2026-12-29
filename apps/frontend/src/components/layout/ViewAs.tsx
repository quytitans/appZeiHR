import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ACCESS_ADMIN_ROLES, getViewAsOptions } from "@/api/access";
import { getViewAsUser } from "@/api/auth";
import { AccessPickers, NO_SELECTION, isEmptySelection } from "@/components/ui/AccessPickers";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";
import { enterViewAs, exitViewAs, getViewAs } from "@/lib/viewAs";
import { useAuthStore } from "@/store/authStore";
import { POSITION_LEVEL_LABELS } from "@/types/personnel";

/** Nút mắt trên thanh đầu trang, mọi admin đều có */
export function ViewAsButton() {
  const role = useAuthStore((state) => state.user?.role);
  const [open, setOpen] = useState(false);
  if (!role || !ACCESS_ADMIN_ROLES.includes(role)) return null;
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        title="View By - xem thử người khác nhìn thấy những gì"
        aria-label="View By - xem thử người khác nhìn thấy những gì"
        className="shrink-0 whitespace-nowrap max-lg:h-10 max-lg:w-10 max-lg:!p-0"
      >
        <Icon name="eye" className="h-5 w-5 lg:h-4 lg:w-4" />
        <span className="hidden lg:inline">View By</span>
      </Button>
      {open && <ViewAsModal onClose={() => setOpen(false)} />}
    </>
  );
}

/** Dải báo luôn hiện khi đang xem với tư cách người khác */
export function ViewAsBar() {
  const user = useAuthStore((state) => state.user);
  const [open, setOpen] = useState(false);
  const viewAs = getViewAs();
  if (!viewAs || !user) return null;
  const action =
    "min-h-[2.5rem] shrink-0 rounded-lg px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[2rem]";
  return (
    <div className="bg-brand-700 text-white" role="status">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-1 sm:px-6 lg:px-8">
        <Icon name="eye" className="h-4 w-4 shrink-0" />
        <p className="min-w-0 flex-1 text-sm leading-tight sm:truncate">
          <span className="max-sm:block max-sm:text-xs max-sm:text-white/80">Đang xem với tư cách (chỉ xem) </span>
          <strong className="font-semibold max-sm:line-clamp-2">{viewAs.label}</strong>
        </p>
        <button type="button" onClick={() => setOpen(true)} className={`${action} hover:bg-white/10`}>
          Đổi
        </button>
        <button type="button" onClick={exitViewAs} className={`${action} bg-white text-brand-700 hover:bg-brand-50`}>
          Thoát
        </button>
      </div>
      {open && <ViewAsModal onClose={() => setOpen(false)} />}
    </div>
  );
}

function ViewAsModal({ onClose }: { onClose: () => void }) {
  const [selection, setSelection] = useState(NO_SELECTION);
  const { data: options, isLoading, isError, refetch } = useQuery({ queryKey: ["view-as-options"], queryFn: getViewAsOptions });

  const [userId] = selection.users;
  const [departmentId] = selection.departments;
  const [positionId] = selection.positions;
  const [level] = selection.levels;
  const account = options?.accounts.find((a) => a.id === userId);
  const group = [
    options?.departments.find((d) => d.id === departmentId)?.name,
    options?.positions.find((p) => p.id === positionId)?.title,
    level && `Zei Level ${POSITION_LEVEL_LABELS[level]}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const label = account
    ? [account.full_name || account.username, account.position_title].filter(Boolean).join(" · ")
    : `Nhóm ${group}`;

  const start = useMutation({
    mutationFn: async () => {
      const target = new URLSearchParams();
      if (account) target.set("user", String(account.id));
      else {
        if (departmentId) target.set("department", String(departmentId));
        if (positionId) target.set("position", String(positionId));
        if (level) target.set("level", level);
      }
      return { target: target.toString(), label, user: await getViewAsUser(target.toString()) };
    },
    onSuccess: enterViewAs,
  });
  const error = start.error && getErrorDetail(start.error);
  const nothing = isEmptySelection(selection);

  return (
    <Modal
      title="View By: xem với tư cách"
      onClose={onClose}
      size="xl"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-sm text-slate-500">
            {nothing ? (
              "Chưa chọn ai"
            ) : (
              <>
                Sẽ xem với tư cách <strong className="font-semibold text-slate-900">{label}</strong>
              </>
            )}
          </p>
          <div className="flex shrink-0 gap-2 max-sm:[&>button]:flex-1">
            <Button variant="secondary" onClick={onClose} disabled={start.isPending}>
              Hủy
            </Button>
            <Button onClick={() => start.mutate()} disabled={nothing || start.isPending || start.isSuccess}>
              <Icon name="eye" className="h-4 w-4" />
              {start.isPending || start.isSuccess ? "Đang mở..." : "Bắt đầu xem"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-800">
        <Icon name="eye" className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Chọn 1 tài khoản để thấy đúng những gì người đó thấy. Hoặc chỉ chọn phòng ban, chức danh / Zei Level để xem như
          một nhân viên thuộc nhóm đó. Chỉ xem, không thay đổi phân quyền hay dữ liệu.
        </p>
      </div>
      {isLoading ? (
        <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>
      ) : isError ? (
        <p className="py-10 text-center text-sm text-red-600">
          Không tải được danh sách.{" "}
          <button type="button" onClick={() => refetch()} className="font-medium underline">
            Thử lại
          </button>
        </p>
      ) : (
        <AccessPickers single options={options} selection={selection} onChange={setSelection} />
      )}
      {start.isError && (
        <p className="mt-3 text-sm text-red-600">
          {!error || error === "VIEW_AS_INVALID" ? "Không xem được với tư cách này. Tài khoản có thể vừa bị khóa, hãy tải lại trang." : error}
        </p>
      )}
    </Modal>
  );
}
