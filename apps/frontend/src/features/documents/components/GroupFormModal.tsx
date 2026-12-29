import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { createDocumentGroup, updateDocumentGroup } from "@/api/documents";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { GROUP_COLOR_KEYS, GROUP_COLORS } from "@/features/documents/groupColors";
import { getErrorDetail } from "@/lib/errors";
import type { DocumentGroup, DocumentGroupColor } from "@/types/documents";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const labelClass = "mb-1 block text-xs font-medium text-slate-600";

/** Thêm (không truyền group) hoặc sửa nhóm nghiệp vụ. */
export function GroupFormModal({ group, onClose }: { group?: DocumentGroup; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [color, setColor] = useState<DocumentGroupColor>(group?.color ?? "brand");

  const mutation = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim(), description: description.trim() || null, color };
      return group ? updateDocumentGroup(group.id, payload) : createDocumentGroup(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["document-groups"] });
      queryClient.invalidateQueries({ queryKey: ["document-group"] });
      onClose();
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (name.trim() && !mutation.isPending) mutation.mutate();
  }

  return (
    <Modal
      title={group ? "Sửa nhóm nghiệp vụ" : "Thêm nhóm nghiệp vụ"}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" form="document-group-form" disabled={!name.trim() || mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : "Lưu"}
          </Button>
        </>
      }
    >
      <form id="document-group-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="group-name" className={labelClass}>
            Tên nhóm <span className="text-red-500">*</span>
          </label>
          <input
            id="group-name"
            value={name}
            maxLength={255}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="group-description" className={labelClass}>
            Mô tả
          </label>
          <textarea
            id="group-description"
            value={description}
            rows={3}
            maxLength={1000}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>
        <fieldset>
          <legend className={labelClass}>
            Màu thư mục: <span className="font-semibold text-slate-900">{GROUP_COLORS[color].label}</span>
          </legend>
          {/* Radio thật nên dùng được phím mũi tên; ô màu là nhãn của nó */}
          <div className="mt-1 grid grid-cols-5 gap-2">
            {GROUP_COLOR_KEYS.map((key) => (
              <label key={key} title={GROUP_COLORS[key].label} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="group-color"
                  value={key}
                  checked={color === key}
                  onChange={() => setColor(key)}
                  aria-label={GROUP_COLORS[key].label}
                  className="peer sr-only"
                />
                <span
                  className={`flex h-11 items-center justify-center rounded-xl ring-offset-2 transition-shadow hover:ring-2 hover:ring-slate-300 peer-checked:ring-2 peer-checked:ring-slate-800 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 ${GROUP_COLORS[key].solid}`}
                >
                  <Icon name={color === key ? "check" : "folder"} className="h-5 w-5" />
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {mutation.isError && (
          <p role="alert" className="text-sm text-red-600">
            {getErrorDetail(mutation.error) ?? "Không lưu được nhóm nghiệp vụ. Vui lòng thử lại."}
          </p>
        )}
      </form>
    </Modal>
  );
}
