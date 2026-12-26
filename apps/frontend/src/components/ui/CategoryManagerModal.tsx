import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const iconButton =
  "rounded-lg p-1.5 text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 disabled:opacity-40";

interface ManagedCategory {
  id: number;
  name: string;
  /** Danh mục "Khác": không sửa/xóa được, nhận mục của danh mục bị xóa */
  is_default: boolean;
}

interface CategoryManagerModalProps<T extends ManagedCategory> {
  title: string;
  /** Tên gọi thứ nằm trong danh mục, vd "tài liệu", "câu hỏi" */
  itemLabel: string;
  placeholder: string;
  queryKey: QueryKey;
  /** Danh sách đang hiển thị tên danh mục, làm mới sau mỗi thay đổi */
  invalidateKeys: QueryKey[];
  load: () => Promise<T[]>;
  getCount: (category: T) => number;
  create: (name: string) => Promise<{ name: string }>;
  rename: (id: number, name: string) => Promise<unknown>;
  remove: (id: number) => Promise<{ moved_count: number; default_category_name: string }>;
  /** Giải thích thêm khi xóa danh mục đang trống */
  emptyDeleteNote?: string;
  onClose: () => void;
}

/** Popup thêm / đổi tên / xóa danh mục, dùng chung cho mọi chức năng có danh mục. Xóa danh mục -> mục bên trong chuyển
 *  sang danh mục mặc định "Khác". */
export function CategoryManagerModal<T extends ManagedCategory>({
  title,
  itemLabel,
  placeholder,
  queryKey,
  invalidateKeys,
  load,
  getCount,
  create,
  rename,
  remove,
  emptyDeleteNote,
  onClose,
}: CategoryManagerModalProps<T>) {
  const queryClient = useQueryClient();
  const { data: categories = [], isLoading, isError } = useQuery({ queryKey, queryFn: load });

  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    queryClient.invalidateQueries({ queryKey });
    for (const key of invalidateKeys) queryClient.invalidateQueries({ queryKey: key });
  }

  function fail(err: unknown, fallback: string) {
    setNotice(null);
    setError(getErrorDetail(err) ?? fallback);
  }

  const createMutation = useMutation({
    mutationFn: create,
    onSuccess: (category) => {
      setNewName("");
      setError(null);
      setNotice(`Đã thêm danh mục "${category.name}".`);
      refresh();
    },
    onError: (err) => fail(err, "Không thêm được danh mục. Vui lòng thử lại."),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => rename(id, name),
    onSuccess: () => {
      setEditing(null);
      setError(null);
      setNotice(null);
      refresh();
    },
    onError: (err) => fail(err, "Không đổi được tên danh mục. Vui lòng thử lại."),
  });

  const deleteMutation = useMutation({
    mutationFn: (category: T) => remove(category.id),
    onSuccess: (result, category) => {
      setDeleting(null);
      setError(null);
      setNotice(
        result.moved_count > 0
          ? `Đã xóa "${category.name}", chuyển ${result.moved_count} ${itemLabel} sang "${result.default_category_name}".`
          : `Đã xóa danh mục "${category.name}".`,
      );
      refresh();
    },
    onError: (err) => {
      setDeleting(null);
      fail(err, "Không xóa được danh mục. Vui lòng thử lại.");
    },
  });

  const defaultName = categories.find((c) => c.is_default)?.name ?? "Khác";

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (name && !createMutation.isPending) createMutation.mutate(name);
  }

  function handleRename(e: FormEvent) {
    e.preventDefault();
    if (!editing || !editing.name.trim() || renameMutation.isPending) return;
    renameMutation.mutate({ id: editing.id, name: editing.name.trim() });
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <form onSubmit={handleCreate} className="flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          maxLength={255}
          placeholder={placeholder}
          aria-label="Tên danh mục mới"
          autoFocus
          className={inputClass}
        />
        <Button type="submit" className="shrink-0 !py-1.5" disabled={!newName.trim() || createMutation.isPending}>
          <Icon name="plus" className="h-4 w-4" />
          Thêm
        </Button>
      </form>

      {(notice || error) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-3 rounded-lg px-3 py-2 text-sm ${error ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}
        >
          {error ?? notice}
        </p>
      )}

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
        {isLoading && <li className="px-3 py-4 text-center text-sm text-slate-400">Đang tải danh mục...</li>}
        {isError && <li className="px-3 py-4 text-center text-sm text-red-600">Không tải được danh mục.</li>}
        {categories.map((category) => {
          const isEditing = editing?.id === category.id;
          return (
            <li key={category.id} className="flex min-h-[44px] items-center gap-2 px-3 py-1.5">
              {isEditing ? (
                <form onSubmit={handleRename} className="flex flex-1 items-center gap-1">
                  <input
                    value={editing.name}
                    onChange={(e) => setEditing({ id: category.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        setEditing(null);
                      }
                    }}
                    maxLength={255}
                    aria-label={`Tên mới cho danh mục ${category.name}`}
                    autoFocus
                    className={inputClass}
                  />
                  <button
                    type="submit"
                    title="Lưu"
                    aria-label="Lưu tên danh mục"
                    disabled={!editing.name.trim() || renameMutation.isPending}
                    className={`${iconButton} text-brand-700 hover:bg-brand-50 focus-visible:ring-brand-500`}
                  >
                    <Icon name="check" className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Hủy"
                    aria-label="Hủy đổi tên"
                    onClick={() => setEditing(null)}
                    className={`${iconButton} hover:bg-slate-100 hover:text-slate-600 focus-visible:ring-brand-500`}
                  >
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm text-slate-800">
                      <span className="truncate">{category.name}</span>
                      {category.is_default && (
                        <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                          Mặc định
                        </span>
                      )}
                    </p>
                    {category.is_default && (
                      <p className="text-xs text-slate-400">Nhận {itemLabel} của danh mục bị xóa · không sửa/xóa được</p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">{getCount(category)} {itemLabel}</span>
                  {!category.is_default && (
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        title="Đổi tên"
                        aria-label={`Đổi tên danh mục ${category.name}`}
                        onClick={() => {
                          setEditing({ id: category.id, name: category.name });
                          setError(null);
                        }}
                        className={`${iconButton} hover:bg-brand-50 hover:text-brand-700 focus-visible:ring-brand-500`}
                      >
                        <Icon name="edit" className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="Xóa"
                        aria-label={`Xóa danh mục ${category.name}`}
                        onClick={() => setDeleting(category)}
                        className={`${iconButton} hover:bg-red-50 hover:text-red-600 focus-visible:ring-red-500`}
                      >
                        <Icon name="trash" className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>

      {deleting && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa danh mục "${deleting.name}"?`}
          confirmLabel="Xóa danh mục"
          message={
            getCount(deleting) > 0 ? (
              <>
                <strong className="text-slate-700">
                  {getCount(deleting)} {itemLabel}
                </strong>{" "}
                trong danh mục này sẽ chuyển sang <strong className="text-slate-700">"{defaultName}"</strong>, không bị xóa.
              </>
            ) : (
              <>Danh mục đang trống. {emptyDeleteNote}</>
            )
          }
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </Modal>
  );
}
