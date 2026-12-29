import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { blobErrorDetail } from "@/api/documents";
import { downloadQuestionTemplate, importQuestions, previewQuestionImport } from "@/api/training";
import { BlockingLoader } from "@/components/ui/BlockingLoader";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { DifficultyBadge } from "@/features/training/components/DifficultyBadge";
import { QuestionAnswer } from "@/features/training/components/QuestionOptionList";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { QUESTION_TYPE_LABELS, type QuestionImportRow } from "@/types/training";

const MAX_MB = 5;

const STATUS: Record<QuestionImportRow["status"], { label: string; className: string }> = {
  new: { label: "Sẽ thêm", className: "bg-brand-50 text-brand-700" },
  exists: { label: "Bỏ qua", className: "bg-slate-100 text-slate-500" },
  error: { label: "Lỗi", className: "bg-red-50 text-red-700" },
};
/** Dòng lỗi lên đầu để thấy ngay việc cần sửa */
const ORDER: QuestionImportRow["status"][] = ["error", "new", "exists"];

/** Nhập câu hỏi từ Excel: chọn file -> backend kiểm tra từng dòng, xem trước -> nhập mọi dòng hợp lệ trong 1 lần */
export function QuestionImportModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const templateMutation = useMutation({
    mutationFn: downloadQuestionTemplate,
    onError: async (err) => toast.error((await blobErrorDetail(err)) ?? "Không tải được file mẫu. Vui lòng thử lại."),
  });

  const previewMutation = useMutation({
    mutationFn: previewQuestionImport,
    onError: (err) => toast.error(getErrorDetail(err) ?? "Không đọc được file. Vui lòng chọn lại file rồi thử lại."),
  });

  const importMutation = useMutation({
    mutationFn: importQuestions,
    onSuccess: ({ created }) => {
      queryClient.invalidateQueries({ queryKey: ["questions"] });
      queryClient.invalidateQueries({ queryKey: ["question-categories"] });
      toast.success(`Đã nhập ${created} câu hỏi`);
      onClose();
    },
    onError: (err) => toast.error(getErrorDetail(err) ?? "Chưa nhập được câu hỏi. Vui lòng thử lại."),
  });

  function pickFile(picked: File | undefined) {
    if (!picked) return;
    if (!picked.name.toLowerCase().endsWith(".xlsx")) {
      toast.error("Chỉ nhận file Excel định dạng .xlsx");
      return;
    }
    if (picked.size > MAX_MB * 1024 * 1024) {
      toast.error(`File vượt quá ${MAX_MB}MB`);
      return;
    }
    setFile(picked);
    previewMutation.reset();
    previewMutation.mutate(picked);
  }

  const preview = previewMutation.data;
  const count = (status: QuestionImportRow["status"]) => preview?.rows.filter((r) => r.status === status).length ?? 0;
  const newCount = count("new");
  const rows = preview ? ORDER.flatMap((status) => preview.rows.filter((r) => r.status === status)) : [];

  return (
    <>
      <Modal
        title="Nhập câu hỏi từ file"
        onClose={onClose}
        size="lg"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Hủy
            </Button>
            <Button
              type="button"
              disabled={!file || !newCount || importMutation.isPending}
              onClick={() => file && importMutation.mutate(file)}
            >
              {newCount ? `Nhập ${newCount} câu hỏi` : "Nhập"}
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-slate-600">
          <p>
            Điền theo file mẫu: trang <strong className="font-medium text-slate-800">Hướng dẫn</strong> mô tả cách điền từng cột, từng loại câu hỏi; trang <strong className="font-medium text-slate-800">Ví dụ</strong> có mẫu sẵn.
          </p>
          <button
            type="button"
            onClick={() => templateMutation.mutate()}
            disabled={templateMutation.isPending}
            className="-mx-2 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg px-2 font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50"
          >
            <Icon name="download" className="h-4 w-4" />
            {templateMutation.isPending ? "Đang tải..." : "Tải file mẫu"}
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = ""; // chọn lại cùng file (sau khi sửa) vẫn nhận
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!previewMutation.isPending) pickFile(e.dataTransfer.files[0]);
          }}
          disabled={previewMutation.isPending}
          className={`mt-2 flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-brand-200 bg-brand-50/50 px-4 text-sm transition-colors hover:border-brand-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            preview ? "py-3" : "py-8"
          }`}
        >
          <Icon
            name={previewMutation.isPending ? "spinner" : "upload"}
            className={`h-6 w-6 text-brand-700 ${previewMutation.isPending ? "animate-spin" : ""}`}
          />
          <span className="max-w-full truncate font-medium text-brand-700">
            {previewMutation.isPending ? "Đang đọc file..." : file ? file.name : "Chọn file Excel"}
          </span>
          <span className="text-xs text-slate-500">
            {file ? "Bấm để chọn file khác" : `Định dạng .xlsx, tối đa ${MAX_MB}MB`}
          </span>
        </button>

        {preview && (
          <>
            <p className="mt-4 text-sm text-slate-600" aria-live="polite">
              <strong className="text-brand-700">{newCount} sẽ thêm</strong>
              {" · "}
              {count("exists")} bỏ qua (trùng){" · "}
              <span className={count("error") ? "font-medium text-red-600" : ""}>{count("error")} lỗi</span>
            </p>
            {preview.new_categories.length > 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
                Sẽ tạo thêm danh mục: {preview.new_categories.join(", ")}
              </p>
            )}
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {rows.map((row) => (
                <li key={row.row_number} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="line-clamp-3 min-w-0 whitespace-pre-line break-words text-sm text-slate-800">
                      {row.content || <span className="text-slate-400">(chưa có nội dung)</span>}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[row.status].className}`}
                    >
                      {STATUS[row.status].label}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span>Dòng {row.row_number}</span>
                    {row.type && <span>{QUESTION_TYPE_LABELS[row.type]}</span>}
                    {row.category && <span className="break-words">{row.category}</span>}
                    {row.difficulty && <DifficultyBadge difficulty={row.difficulty} />}
                  </div>
                  {row.status !== "exists" && (row.options.length > 0 || row.sample_answer) && <QuestionAnswer question={row} />}
                  {row.message && (
                    <p className={`mt-1 text-xs ${row.status === "error" ? "font-medium text-red-600" : "text-slate-500"}`}>
                      {row.message}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Modal>
      {importMutation.isPending && (
        <BlockingLoader title="Đang nhập câu hỏi" message="Vui lòng không đóng trang cho tới khi xong." />
      )}
    </>
  );
}
