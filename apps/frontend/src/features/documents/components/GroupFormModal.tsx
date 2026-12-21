import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { createDocumentGroup, updateDocumentGroup } from "@/api/documents";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";
import type { DocumentGroup } from "@/types/documents";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";
const labelClass = "mb-1 block text-xs font-medium text-slate-600";

/** Thêm (không truyền group) hoặc sửa nhóm nghiệp vụ. */
export function GroupFormModal({ group, onClose }: { group?: DocumentGroup; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");

  const mutation = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim(), description: description.trim() || null };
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
        {mutation.isError && (
          <p role="alert" className="text-sm text-red-600">
            {getErrorDetail(mutation.error) ?? "Không lưu được nhóm nghiệp vụ. Vui lòng thử lại."}
          </p>
        )}
      </form>
    </Modal>
  );
}
