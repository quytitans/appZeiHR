import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { createPosition, deletePosition, listPositions, updatePosition } from "@/api/personnel";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { APPROVAL_LEVEL_LABELS, type ApprovalLevel } from "@/types/auth";
import { POSITION_LEVEL_LABELS, type Position, type PositionLevel } from "@/types/personnel";

export function PositionSection() {
  const queryClient = useQueryClient();
  const { data: positions = [], isLoading } = useQuery({
    queryKey: ["positions"],
    queryFn: listPositions,
  });

  const [editing, setEditing] = useState<Position | "new" | null>(null);
  const [title, setTitle] = useState("");
  // Zei Level bắt buộc chọn: "" = chưa chọn
  const [level, setLevel] = useState<PositionLevel | "">("");
  const [submitted, setSubmitted] = useState(false);
  const titleError = submitted && !title.trim() ? "Chưa nhập tên chức danh" : null;
  const levelError = submitted && !level ? "Chưa chọn Zei Level" : null;
  const [approvalLevel, setApprovalLevel] = useState<ApprovalLevel>("staff");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Position | null>(null);
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);

  function openCreate() {
    setTitle("");
    setLevel("");
    setSubmitted(false);
    setApprovalLevel("staff");
    setError(null);
    setEditing("new");
  }

  function openEdit(position: Position) {
    setTitle(position.title);
    setLevel(position.level);
    setSubmitted(false);
    setApprovalLevel(position.approval_level);
    setError(null);
    setEditing(position);
  }

  const saveMutation = useMutation({
    mutationFn: async (level: PositionLevel) => {
      const payload = { title: title.trim(), level, approval_level: approvalLevel };
      if (editing && editing !== "new") {
        return updatePosition(editing.id, payload);
      }
      return createPosition(payload);
    },
    onSuccess: () => {
      // Hồ sơ hiện tên chức danh + level của chức danh
      for (const key of ["positions", "employees", "employee", "my-profile"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      setEditing(null);
    },
    onError: (err) => {
      setError(getErrorDetail(err) ?? "Không thể lưu chức danh. Vui lòng thử lại.");
    },
  });

  /** Đổi Zei Level ngay trên bảng */
  const levelMutation = useMutation({
    mutationFn: ({ position, level }: { position: Position; level: PositionLevel }) =>
      updatePosition(position.id, { title: position.title, level, approval_level: position.approval_level }),
    onSuccess: async (saved) => {
      toast.success(`${saved.title}: Zei Level ${POSITION_LEVEL_LABELS[saved.level]}`);
      for (const key of ["employees", "employee", "my-profile"]) queryClient.invalidateQueries({ queryKey: [key] });
      await queryClient.invalidateQueries({ queryKey: ["positions"] });
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không đổi được Zei Level. Vui lòng thử lại."),
  });

  const levelSelect = (position: Position) => {
    const saving = levelMutation.isPending && levelMutation.variables.position.id === position.id;
    return (
      <select
        value={saving ? levelMutation.variables.level : position.level}
        disabled={levelMutation.isPending}
        onChange={(e) => levelMutation.mutate({ position, level: e.target.value as PositionLevel })}
        aria-label={`Zei Level của ${position.title}`}
        className="min-h-[2.5rem] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:opacity-60 sm:min-h-0"
      >
        {Object.entries(POSITION_LEVEL_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    );
  };

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deletePosition(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["positions"] });
      setRowError(null);
      setDeleting(null);
    },
    onError: (err, id) => {
      setDeleting(null);
      setRowError({
        id,
        message: getErrorDetail(err) ?? "Không thể xóa chức danh. Vui lòng thử lại.",
      });
    },
  });

  function handleDelete(position: Position) {
    setRowError(null);
    setDeleting(position);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitted(true);
    if (!title.trim() || !level) return;
    saveMutation.mutate(level);
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Chức danh</h2>
          <p className="text-xs text-slate-400">{positions.length} chức danh. Zei Level của nhân viên tự lấy theo chức danh.</p>
        </div>
        <Button onClick={openCreate}>
          <Icon name="plus" className="h-4 w-4" />
          Thêm
        </Button>
      </div>

      {isLoading && <p className="px-5 py-6 text-sm text-slate-400">Đang tải...</p>}
      {!isLoading && positions.length === 0 && (
        <p className="px-5 py-6 text-sm text-slate-400">Chưa có chức danh nào.</p>
      )}

      {positions.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-5 py-2.5">Tên chức danh</th>
              <th className="hidden px-3 py-2.5 sm:table-cell">Zei Level</th>
              <th className="hidden px-3 py-2.5 sm:table-cell">Quản lý trực tiếp</th>
              <th className="px-5 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {positions.map((position) => (
              <tr key={position.id}>
                <td className="px-5 py-3">
                  <div className="font-medium text-slate-900">{position.title}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 sm:hidden">
                    {levelSelect(position)}
                    Quản lý trực tiếp: {APPROVAL_LEVEL_LABELS[position.approval_level]}
                  </div>
                  {rowError?.id === position.id && (
                    <p className="mt-1 text-xs text-red-600">{rowError.message}</p>
                  )}
                </td>
                <td className="hidden px-3 py-3 sm:table-cell">
                  {levelSelect(position)}
                </td>
                <td className="hidden px-3 py-3 text-slate-600 sm:table-cell">{APPROVAL_LEVEL_LABELS[position.approval_level]}</td>
                <td className="px-5 py-3">
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(position)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-700"
                      aria-label={`Sửa ${position.title}`}
                    >
                      <Icon name="edit" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(position)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Xóa ${position.title}`}
                    >
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {editing && (
        <Modal
          title={editing === "new" ? "Thêm chức danh" : "Sửa chức danh"}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Hủy
              </Button>
              <Button type="submit" form="position-form" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Đang lưu..." : "Lưu"}
              </Button>
            </>
          }
        >
          <form id="position-form" noValidate onSubmit={handleSubmit} className="space-y-4">
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="position_title">
                Tên chức danh <span className="text-red-500">*</span>
              </label>
              <input
                id="position_title"
                aria-required
                aria-invalid={!!titleError}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 ${titleError ? "border-red-400" : "border-slate-300"}`}
              />
              {titleError && <p className="mt-1 text-xs text-red-600">{titleError}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="position_level">
                Zei Level <span className="text-red-500">*</span>
              </label>
              <select
                id="position_level"
                value={level}
                onChange={(e) => setLevel(e.target.value as PositionLevel | "")}
                aria-required
                aria-invalid={!!levelError}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 ${levelError ? "border-red-400" : "border-slate-300"}`}
              >
                {!level && <option value="">— Chọn —</option>}
                {Object.entries(POSITION_LEVEL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {levelError && <p className="mt-1 text-xs text-red-600">{levelError}</p>}
              <p className="mt-1 text-xs text-slate-400">Áp dụng ngay cho mọi nhân viên giữ chức danh này.</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="position_approval_level">
                Quản lý trực tiếp
              </label>
              <select
                id="position_approval_level"
                value={approvalLevel}
                onChange={(e) => setApprovalLevel(e.target.value as ApprovalLevel)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                {Object.entries(APPROVAL_LEVEL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-400">
                Đang dùng cho luồng duyệt đơn nghỉ. Chọn Nhân viên → Trưởng phòng xác nhận → Giám đốc duyệt;
                Trưởng phòng → Giám đốc duyệt; Giám đốc → CEO duyệt; CEO → đơn tự được duyệt.
              </p>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          tone="danger"
          title="Xóa chức danh?"
          message={<>Xóa chức danh <strong className="text-slate-700">{deleting.title}</strong>? Không xóa được nếu đang có nhân viên giữ chức danh này.</>}
          confirmLabel="Xóa"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deleting.id)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
