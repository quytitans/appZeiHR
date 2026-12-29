import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";

export interface SelectableCategory {
  id: number;
  name: string;
  /** Danh mục "Khác": không sửa/xóa được, nhận mục của danh mục bị xóa */
  is_default: boolean;
}

const MAX_NAME = 255;
const rowIcon =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 sm:h-8 sm:w-8";
const smallInput =
  "min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 sm:py-1.5";

/**
 * Ô chọn danh mục có thêm / đổi tên / xóa NGAY TRONG danh sách xổ xuống (không cần popup quản lý riêng).
 * Dữ liệu tự tải qua `load`, mọi thay đổi làm mới `queryKey` + `invalidateKeys`. Xóa danh mục -> mục bên trong chuyển
 * về "Khác"; đang chọn đúng danh mục bị xóa thì tự chọn "Khác".
 * Dùng làm BỘ LỌC: truyền `allLabel` (mục đầu "Tất cả danh mục", value ""). Khi đó thêm danh mục không tự chọn, xóa danh
 * mục đang lọc thì về "Tất cả". Người không có quyền sửa: `canManage={false}`, chỉ còn danh sách để chọn.
 */
export function ManagedCategorySelect<T extends SelectableCategory>({
  id,
  value,
  onChange,
  queryKey,
  invalidateKeys = [],
  load,
  getCount,
  create,
  rename,
  remove,
  itemLabel,
  placeholder = "Chọn danh mục",
  invalid,
  allLabel,
  canManage = true,
  emptyDeleteNote,
  ariaLabel,
  className = "",
  buttonClassName = "py-2.5",
}: {
  id?: string;
  /** id danh mục đang chọn, "" = chưa chọn */
  value: string;
  onChange: (id: string) => void;
  queryKey: QueryKey;
  invalidateKeys?: QueryKey[];
  load: () => Promise<T[]>;
  getCount?: (category: T) => number;
  create: (name: string) => Promise<{ id: number; name: string }>;
  rename: (id: number, name: string) => Promise<unknown>;
  remove: (id: number) => Promise<{ moved_count: number; default_category_name: string }>;
  /** Tên thứ nằm trong danh mục, vd "kỳ" */
  itemLabel: string;
  placeholder?: string;
  invalid?: boolean;
  allLabel?: string;
  canManage?: boolean;
  /** Câu thêm vào hộp xác nhận xóa, vd nói về mục đang nằm trong Lưu trữ */
  emptyDeleteNote?: string;
  ariaLabel?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const queryClient = useQueryClient();
  const { data: categories = [], isLoading, isError } = useQuery({ queryKey, queryFn: load });
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const selected = categories.find((c) => String(c.id) === value);

  // Bấm ra ngoài thì đóng (trừ lúc đang hỏi xác nhận xóa: hộp xác nhận nằm ngoài khung này)
  useEffect(() => {
    if (!open || deleting) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) close();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, deleting]);

  function close() {
    setOpen(false);
    setEditing(null);
    setNewName("");
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey });
    for (const key of invalidateKeys) queryClient.invalidateQueries({ queryKey: key });
  }
  const fail = (fallback: string) => (err: unknown) => toast.error(getErrorDetail(err) ?? fallback);

  const createMutation = useMutation({
    mutationFn: (name: string) => create(name),
    onSuccess: async (category) => {
      await refresh();
      toast.success(`Đã thêm danh mục “${category.name}”`);
      if (allLabel) {
        setNewName(""); // đang là bộ lọc: để mở cho thêm tiếp, không lọc theo danh mục còn trống
        return;
      }
      onChange(String(category.id));
      close();
      buttonRef.current?.focus();
    },
    onError: fail("Không thêm được danh mục. Vui lòng thử lại."),
  });
  const renameMutation = useMutation({
    mutationFn: (target: { id: number; name: string }) => rename(target.id, target.name),
    onSuccess: async () => {
      await refresh();
      setEditing(null);
      toast.success("Đã đổi tên danh mục");
    },
    onError: fail("Không đổi tên được danh mục. Vui lòng thử lại."),
  });
  const removeMutation = useMutation({
    mutationFn: (category: T) => remove(category.id),
    onSuccess: async (result, category) => {
      await refresh();
      if (String(category.id) === value) {
        const fallback = allLabel ? undefined : queryClient.getQueryData<T[]>(queryKey)?.find((c) => c.is_default);
        onChange(fallback ? String(fallback.id) : "");
      }
      toast.success(
        result.moved_count
          ? `Đã xóa danh mục, ${result.moved_count} ${itemLabel} chuyển sang “${result.default_category_name}”`
          : "Đã xóa danh mục",
      );
    },
    onError: fail("Không xóa được danh mục. Vui lòng thử lại."),
    onSettled: () => setDeleting(null),
  });
  const busy = createMutation.isPending || renameMutation.isPending || removeMutation.isPending;

  function submitNew(event: FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (name && !busy) createMutation.mutate(name);
  }

  function submitRename() {
    if (!editing) return;
    const name = editing.name.trim();
    const current = categories.find((c) => c.id === editing.id);
    if (!name || name === current?.name) setEditing(null);
    else if (!busy) renameMutation.mutate({ id: editing.id, name });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    if (editing) setEditing(null);
    else {
      close();
      buttonRef.current?.focus();
    }
  }

  return (
    <div ref={rootRef} className={`relative ${className}`} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel && `${ariaLabel}: ${selected?.name ?? allLabel ?? placeholder}`}
        aria-invalid={invalid}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 text-left text-sm focus:outline-none focus:ring-2 ${buttonClassName} ${
          invalid
            ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
            : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
        }`}
      >
        <span className={`truncate ${selected || allLabel ? "text-slate-900" : "text-slate-400"}`}>
          {selected?.name ?? allLabel ?? (isLoading ? "Đang tải..." : placeholder)}
        </span>
        <Icon
          name="chevron-right"
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
        />
      </button>
      {isError && <p className="mt-1 text-xs text-red-600">Không tải được danh mục. Vui lòng tải lại trang.</p>}

      {open && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 sm:right-auto sm:w-max sm:min-w-full sm:max-w-sm overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <ul role="listbox" aria-label="Danh mục" className="max-h-72 overflow-y-auto py-1">
            {allLabel && (
              <li className={value ? "hover:bg-slate-50" : "bg-brand-50"}>
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  onClick={() => {
                    onChange("");
                    close();
                    buttonRef.current?.focus();
                  }}
                  className="flex min-h-[2.5rem] w-full items-center gap-2 px-3 text-left text-sm focus:outline-none focus-visible:bg-brand-50"
                >
                  <Icon name="check" className={`h-4 w-4 shrink-0 text-brand-700 ${value ? "invisible" : ""}`} />
                  <span className={value ? "text-slate-800" : "font-medium text-brand-800"}>{allLabel}</span>
                </button>
              </li>
            )}
            {categories.map((category) => {
              const isSelected = String(category.id) === value;
              const count = getCount?.(category);
              if (editing?.id === category.id)
                return (
                  <li key={category.id} className="flex items-center gap-1 px-2 py-1">
                    <input
                      value={editing.name}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          submitRename();
                        }
                      }}
                      maxLength={MAX_NAME}
                      autoFocus
                      aria-label={`Tên mới của danh mục ${category.name}`}
                      className={smallInput}
                    />
                    <button
                      type="button"
                      onClick={submitRename}
                      disabled={busy}
                      title="Lưu"
                      aria-label="Lưu tên danh mục"
                      className={`${rowIcon} text-brand-700 hover:bg-brand-50`}
                    >
                      <Icon name="check" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      title="Hủy"
                      aria-label="Hủy đổi tên"
                      className={`${rowIcon} hover:bg-slate-100 hover:text-slate-600`}
                    >
                      <Icon name="close" className="h-4 w-4" />
                    </button>
                  </li>
                );
              return (
                <li key={category.id} className={`group flex items-center pr-1 ${isSelected ? "bg-brand-50" : "hover:bg-slate-50"}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(String(category.id));
                      close();
                      buttonRef.current?.focus();
                    }}
                    className="flex min-h-[2.5rem] min-w-0 flex-1 items-center gap-2 px-3 text-left text-sm focus:outline-none focus-visible:bg-brand-50"
                  >
                    <Icon name="check" className={`h-4 w-4 shrink-0 text-brand-700 ${isSelected ? "" : "invisible"}`} />
                    <span title={category.name} className={`truncate ${isSelected ? "font-medium text-brand-800" : "text-slate-800"}`}>
                      {category.name}
                    </span>
                    {count !== undefined && <span className="shrink-0 text-xs text-slate-400">{count}</span>}
                    {category.is_default && canManage && <span className="shrink-0 text-xs text-slate-400">· mặc định</span>}
                  </button>
                  {!category.is_default && canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditing({ id: category.id, name: category.name })}
                        disabled={busy}
                        title="Đổi tên"
                        aria-label={`Đổi tên danh mục ${category.name}`}
                        className={`${rowIcon} hover:bg-brand-100 hover:text-brand-700`}
                      >
                        <Icon name="edit" className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(category)}
                        disabled={busy}
                        title="Xóa"
                        aria-label={`Xóa danh mục ${category.name}`}
                        className={`${rowIcon} hover:bg-red-50 hover:text-red-600`}
                      >
                        <Icon name="trash" className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {canManage && (
          <form onSubmit={submitNew} className="flex items-center gap-1 border-t border-slate-100 bg-slate-50/60 p-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={MAX_NAME}
              placeholder="Thêm danh mục mới"
              aria-label="Tên danh mục mới"
              className={smallInput}
            />
            <button
              type="submit"
              disabled={!newName.trim() || busy}
              className="inline-flex min-h-[2.5rem] shrink-0 items-center gap-1 rounded-lg bg-brand-700 px-3 text-sm font-medium text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:opacity-50 sm:min-h-[2.25rem]"
            >
              <Icon name="plus" className="h-4 w-4" />
              {createMutation.isPending ? "Đang thêm..." : "Thêm"}
            </button>
          </form>
          )}
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          tone="danger"
          title={`Xóa danh mục “${deleting.name}”?`}
          message={
            (getCount && getCount(deleting) > 0
              ? `${getCount(deleting)} ${itemLabel} trong danh mục này sẽ chuyển sang “Khác”.`
              : `Danh mục chưa có ${itemLabel} nào.`) + (emptyDeleteNote ? ` ${emptyDeleteNote}` : "")
          }
          confirmLabel="Xóa"
          loading={removeMutation.isPending}
          onConfirm={() => removeMutation.mutate(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
