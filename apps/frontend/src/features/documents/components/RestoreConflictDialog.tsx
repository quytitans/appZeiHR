import { useState, type FormEvent, type ReactNode } from "react";

import type { RestoreOptions } from "@/api/documents";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { ArchiveItem, GroupNameConflict } from "@/types/documents";

interface RestoreConflictDialogProps {
  item: ArchiveItem;
  conflict: GroupNameConflict;
  loading: boolean;
  error: string | null;
  onSubmit: (options: RestoreOptions) => void;
  onClose: () => void;
}

function Option({
  checked,
  onSelect,
  title,
  hint,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  title: ReactNode;
  hint: string;
  children?: ReactNode;
}) {
  return (
    <div className={`rounded-xl border p-4 ${checked ? "border-brand-500 bg-brand-50" : "border-slate-200"}`}>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="radio"
          name="restore-option"
          checked={checked}
          onChange={onSelect}
          className="mt-1 h-4 w-4 shrink-0 accent-brand-700"
        />
        <span>
          <span className="block break-words text-sm font-medium text-slate-900">{title}</span>
          <span className="mt-0.5 block text-sm text-slate-500">{hint}</span>
        </span>
      </label>
      {children}
    </div>
  );
}

/** Tên nhóm cần khôi phục đã bị nhóm khác dùng: chọn gộp vào nhóm đó hoặc đặt tên nhóm khác. */
export function RestoreConflictDialog({
  item,
  conflict,
  loading,
  error,
  onSubmit,
  onClose,
}: RestoreConflictDialogProps) {
  const [option, setOption] = useState<"merge" | "rename">("merge");
  const [newName, setNewName] = useState("");
  const subject = item.kind === "group" ? "Các tài liệu trong thư mục" : "Tài liệu";
  const canSubmit = !loading && (option === "merge" || !!newName.trim());

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    onSubmit(
      option === "merge" ? { merge_into_group_id: conflict.group_id } : { new_group_name: newName.trim() },
    );
  }

  return (
    <Modal
      title="Tên nhóm đã được sử dụng"
      onClose={() => !loading && onClose()}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
            Hủy
          </Button>
          <Button type="submit" form="restore-conflict-form" disabled={!canSubmit}>
            {loading ? "Đang khôi phục..." : "Khôi phục"}
          </Button>
        </>
      }
    >
      <form id="restore-conflict-form" onSubmit={handleSubmit} className="space-y-3">
        <p className="break-words text-sm text-slate-600">
          Đang có nhóm nghiệp vụ khác tên <strong className="text-slate-900">{conflict.group_name}</strong>. Bạn muốn khôi
          phục "{item.name}" vào đâu?
        </p>
        <Option
          checked={option === "merge"}
          onSelect={() => setOption("merge")}
          title={`Chuyển vào nhóm "${conflict.group_name}" đang có`}
          hint={`${subject} sẽ theo phân quyền xem của nhóm này.`}
        />
        <Option
          checked={option === "rename"}
          onSelect={() => setOption("rename")}
          title="Lưu vào nhóm có tên khác"
          hint={`${subject} sẽ nằm trong nhóm riêng, giữ phân quyền xem của nhóm cũ.`}
        >
          {option === "rename" && (
            <input
              value={newName}
              maxLength={255}
              autoFocus
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nhập tên nhóm"
              aria-label="Tên nhóm mới"
              className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
          )}
        </Option>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
