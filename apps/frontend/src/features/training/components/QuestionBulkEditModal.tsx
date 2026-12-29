import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABELS,
  type QuestionCategoryWithCount,
  type QuestionDifficulty,
} from "@/types/training";

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

/** Đổi danh mục hoặc độ khó cho các câu hỏi đã tick. Đề đã tạo không đổi theo (đề giữ bản chép câu hỏi). */
export function QuestionBulkEditModal({
  mode,
  count,
  categories,
  saving,
  onSave,
  onClose,
}: {
  mode: "category" | "difficulty";
  count: number;
  categories: QuestionCategoryWithCount[];
  saving: boolean;
  onSave: (value: { category_id?: number; difficulty?: QuestionDifficulty }) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const isCategory = mode === "category";
  const label = isCategory ? "Danh mục mới" : "Độ khó mới";

  return (
    <Modal
      title={isCategory ? `Đổi danh mục ${count} câu hỏi` : `Đổi độ khó ${count} câu hỏi`}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button
            disabled={!value || saving}
            onClick={() =>
              onSave(isCategory ? { category_id: Number(value) } : { difficulty: value as QuestionDifficulty })
            }
          >
            {saving ? "Đang lưu..." : "Lưu"}
          </Button>
        </>
      }
    >
      <label className="block text-sm font-medium text-slate-700">
        {label}
        <select
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          className={`${selectClass} mt-1.5`}
        >
          <option value="">-- Chọn --</option>
          {isCategory
            ? categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            : QUESTION_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {QUESTION_DIFFICULTY_LABELS[d]}
                </option>
              ))}
        </select>
      </label>
      <p className="mt-3 text-sm text-slate-500">Đề thi đã tạo không thay đổi theo, vì mỗi đề giữ bản chép của câu hỏi.</p>
    </Modal>
  );
}
