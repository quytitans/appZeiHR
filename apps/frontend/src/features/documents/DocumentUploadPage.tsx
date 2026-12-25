import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { getDocumentGroup, getUploadConfig, listGroupCategories } from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { BlockingLoader } from "@/components/ui/BlockingLoader";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { DocumentGroupNotFound } from "@/features/documents/components/DocumentGroupNotFound";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { createUploadKey, getFileProblem, uploadDocuments } from "@/features/documents/upload";
import { useAuthStore } from "@/store/authStore";
import type { DocumentCategory } from "@/types/documents";

/** Khớp độ dài cột issued_documents.title */
const TITLE_MAX_LENGTH = 255;

interface DraftDocument {
  id: number;
  file: File;
  title: string;
  description: string;
  /** "" = chưa chọn */
  categoryId: string;
  uploadKey: string;
  /** Lý do lần tải lên trước bị lỗi */
  uploadError?: string;
}

type DraftFields = Pick<DraftDocument, "title" | "description" | "categoryId">;

/** Id ô nhập đầu tiên còn thiếu của 1 tài liệu, null nếu đã đủ */
function firstMissingField(draft: DraftDocument): string | null {
  if (!draft.title.trim()) return `title-${draft.id}`;
  if (!draft.description.trim()) return `description-${draft.id}`;
  if (!draft.categoryId) return `category-${draft.id}`;
  return null;
}

/** Tên file bỏ đuôi, dùng điền sẵn tiêu đề và mô tả. NFC: file từ máy Mac tách rời dấu tiếng Việt. */
function nameWithoutExtension(fileName: string): string {
  const name = fileName.normalize("NFC");
  return name.replace(/\.[^.]+$/, "").trim() || name;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fieldClass(hasError: boolean): string {
  return `w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
    hasError
      ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
      : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30"
  }`;
}

/** 1 dòng của bảng nhập thông tin; dưới md mỗi dòng xếp dọc thành 1 thẻ. */
function DraftRow({
  draft,
  index,
  categories,
  showErrors,
  onChange,
  onRemove,
}: {
  draft: DraftDocument;
  index: number;
  categories: DocumentCategory[];
  showErrors: boolean;
  onChange: (patch: Partial<DraftFields>) => void;
  onRemove: () => void;
}) {
  const titleId = `title-${draft.id}`;
  const descriptionId = `description-${draft.id}`;
  const categoryId = `category-${draft.id}`;
  const titleError = showErrors && !draft.title.trim();
  const descriptionError = showErrors && !draft.description.trim();
  const categoryError = showErrors && !draft.categoryId;
  // Từ md trở lên tiêu đề cột đã thay nhãn, nhãn chỉ còn cho trình đọc màn hình
  const labelClass = "mb-1 block text-xs font-medium text-slate-600 md:sr-only";

  return (
    <tr className="relative block space-y-3 p-4 align-top md:table-row md:space-y-0 md:p-0">
      <td className="hidden px-4 py-5 text-center text-slate-500 md:table-cell">{index + 1}</td>
      <td className="block pr-10 md:table-cell md:px-4 md:py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Icon name="documents" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="line-clamp-2 break-all font-medium text-slate-900" title={draft.file.name}>
              {draft.file.name}
            </p>
            <p className="text-xs text-slate-400">{formatFileSize(draft.file.size)}</p>
            {draft.uploadError && (
              <p role="alert" className="mt-0.5 text-xs text-red-600">
                {draft.uploadError}
              </p>
            )}
          </div>
        </div>
      </td>
      <td className="block md:table-cell md:px-4 md:py-3">
        <label htmlFor={titleId} className={labelClass}>
          Tiêu đề tài liệu <span className="text-red-500">*</span>
        </label>
        <textarea
          id={titleId}
          value={draft.title}
          rows={2}
          maxLength={TITLE_MAX_LENGTH}
          // Tiêu đề chỉ 1 dòng: dùng textarea để chữ dài tự xuống hàng, nhưng không nhận ký tự xuống dòng
          onChange={(e) => onChange({ title: e.target.value.replace(/\r?\n/g, " ") })}
          placeholder="Nhập tiêu đề tài liệu"
          aria-invalid={titleError}
          className={fieldClass(titleError)}
        />
        {titleError && <p className="mt-1 text-xs text-red-600">Vui lòng nhập tiêu đề tài liệu</p>}
      </td>
      <td className="block md:table-cell md:px-4 md:py-3">
        <label htmlFor={descriptionId} className={labelClass}>
          Mô tả tài liệu <span className="text-red-500">*</span>
        </label>
        <textarea
          id={descriptionId}
          value={draft.description}
          rows={2}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder="Nhập mô tả ngắn về nội dung tài liệu"
          aria-invalid={descriptionError}
          className={fieldClass(descriptionError)}
        />
        {descriptionError && <p className="mt-1 text-xs text-red-600">Vui lòng nhập mô tả tài liệu</p>}
      </td>
      <td className="block md:table-cell md:px-4 md:py-3">
        <label htmlFor={categoryId} className={labelClass}>
          Danh mục <span className="text-red-500">*</span>
        </label>
        <select
          id={categoryId}
          value={draft.categoryId}
          onChange={(e) => onChange({ categoryId: e.target.value })}
          aria-invalid={categoryError}
          className={`bg-white ${fieldClass(categoryError)}`}
        >
          <option value="">Chọn danh mục</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {categoryError && <p className="mt-1 text-xs text-red-600">Vui lòng chọn danh mục</p>}
      </td>
      <td className="absolute right-3 top-1 md:static md:table-cell md:px-3 md:py-4 md:text-center">
        <button
          type="button"
          onClick={onRemove}
          title="Bỏ tài liệu này"
          aria-label={`Bỏ tài liệu ${draft.file.name}`}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          <Icon name="trash" className="h-4 w-4" />
        </button>
      </td>
    </tr>
  );
}

/** Upload 1 hoặc nhiều tài liệu vào 1 nhóm nghiệp vụ (/documents/:groupId/upload). */
export function DocumentUploadPage() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const groupId = Number(useParams().groupId);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [drafts, setDrafts] = useState<DraftDocument[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Khác null = đang tải lên, hiện lớp phủ chờ
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const groupQuery = useQuery({
    queryKey: ["document-group", groupId],
    queryFn: () => getDocumentGroup(groupId),
    enabled: !!user && Number.isFinite(groupId),
    retry: false,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["document-categories", groupId],
    queryFn: () => listGroupCategories(groupId),
    enabled: !!user && Number.isFinite(groupId),
  });

  const configQuery = useQuery({
    queryKey: ["document-upload-config"],
    queryFn: getUploadConfig,
    enabled: !!user,
  });
  const config = configQuery.data;

  function addFiles(files: File[]) {
    if (files.length === 0 || !config) return;
    const problems: string[] = [];
    const accepted: File[] = [];
    for (const file of files) {
      const problem = getFileProblem(file, config);
      if (problem) problems.push(`"${file.name}" ${problem}`);
      else accepted.push(file);
    }
    const room = config.max_files - drafts.length;
    if (accepted.length > room) {
      problems.push(`mỗi lần chỉ tải lên tối đa ${config.max_files} tài liệu, đã bỏ bớt ${accepted.length - room} file`);
    }
    const added = accepted.slice(0, room).map((file) => {
      // Điền sẵn bằng tên file, người dùng vẫn sửa lại được
      const name = nameWithoutExtension(file.name);
      return {
        id: nextId.current++,
        file,
        title: name.slice(0, TITLE_MAX_LENGTH),
        description: name,
        categoryId: "",
        uploadKey: createUploadKey(),
      };
    });
    setDrafts((prev) => [...prev, ...added]);
    setShowErrors(false);
    setNotice(problems.length > 0 ? `Có file không được thêm: ${problems.join("; ")}.` : null);
  }

  function updateDraft(id: number, patch: Partial<DraftDocument>) {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }

  function removeDraft(id: number) {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!config || progress) return;
    setShowErrors(true);
    setNotice(null);
    const missing = drafts.map(firstMissingField).find((fieldId) => fieldId !== null);
    if (missing) {
      document.getElementById(missing)?.focus();
      return;
    }

    const total = drafts.length;
    setProgress({ done: 0, total });
    const errors = await uploadDocuments(
      drafts.map((d) => ({
        file: d.file,
        title: d.title.trim(),
        description: d.description.trim(),
        category_id: Number(d.categoryId),
        group_id: groupId,
        upload_key: d.uploadKey,
      })),
      config.concurrency,
      (done) => setProgress({ done, total }),
    );
    setProgress(null);
    for (const key of ["documents", "document-group", "document-groups"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }

    if (errors.size === 0) {
      navigate(`/documents/${groupId}`, { replace: true, state: { uploadedCount: total } });
      return;
    }
    // Chỉ giữ lại file lỗi để bấm Lưu thử lại
    setDrafts(
      drafts
        .filter((d) => errors.has(d.uploadKey))
        .map((d) => ({ ...d, uploadError: errors.get(d.uploadKey) })),
    );
    setNotice(
      `Đã tải lên ${total - errors.size}/${total} tài liệu. ${errors.size} tài liệu còn lại trong bảng bị lỗi, bấm Lưu để thử lại.`,
    );
  }

  if (!user) return <DocumentsLoginRequired />;
  if (groupQuery.isError || !Number.isFinite(groupId)) return <DocumentGroupNotFound />;
  // Quyền upload do backend quyết định (admin + người được phân quyền)
  if (config?.can_upload === false) return <Navigate to={`/documents/${groupId}`} replace />;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
          <Link to="/documents" className="hover:text-brand-700 hover:underline">
            Tài liệu văn bản ban hành
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <Link to={`/documents/${groupId}`} className="hover:text-brand-700 hover:underline">
            {groupQuery.data?.name ?? "..."}
          </Link>
          <Icon name="chevron-right" className="h-3.5 w-3.5" />
          <span className="font-medium text-slate-700">Upload tài liệu</span>
        </nav>
        <h1 className="mb-3 text-xl font-bold text-slate-900 sm:mb-6">Upload tài liệu</h1>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Thông tin tài liệu{drafts.length > 0 && ` (${drafts.length})`}
                </h2>
                <p className="text-sm text-slate-500">
                  {config
                    ? `Tối đa ${config.max_files} tài liệu mỗi lần, mỗi file không quá ${config.max_size_mb}MB. Hỗ trợ: ${config.extensions.join(", ")}. Tiêu đề và mô tả được điền sẵn theo tên file, có thể sửa lại.`
                    : "Chọn một hoặc nhiều tài liệu, sau đó kiểm tra thông tin từng tài liệu."}
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={config?.extensions.map((ext) => `.${ext}`).join(",")}
                className="hidden"
                aria-label="Chọn tài liệu"
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  // Cho phép chọn lại đúng file vừa bỏ
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
                disabled={!config?.is_ready || drafts.length >= config.max_files}
                className="shrink-0"
              >
                <Icon name="plus" className="h-4 w-4" />
                {drafts.length > 0 ? "Chọn thêm tài liệu" : "Chọn tài liệu"}
              </Button>
            </div>
            {drafts.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">Chưa chọn tài liệu nào.</p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="block w-full text-left text-sm md:table md:table-fixed">
                  <thead className="hidden bg-brand-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500 md:table-header-group">
                    <tr>
                      <th className="w-14 px-4 py-3 text-center">STT</th>
                      <th className="w-1/5 px-4 py-3">File tài liệu</th>
                      <th className="px-4 py-3">
                        Tiêu đề tài liệu <span className="text-red-500">*</span>
                      </th>
                      <th className="px-4 py-3">
                        Mô tả tài liệu <span className="text-red-500">*</span>
                      </th>
                      <th className="w-52 px-4 py-3">
                        Danh mục <span className="text-red-500">*</span>
                      </th>
                      <th className="w-16 px-3 py-3 text-center">Bỏ</th>
                    </tr>
                  </thead>
                  <tbody className="block divide-y divide-slate-100 md:table-row-group">
                    {drafts.map((draft, index) => (
                      <DraftRow
                        key={draft.id}
                        draft={draft}
                        index={index}
                        categories={categories}
                        showErrors={showErrors}
                        onChange={(patch) => updateDraft(draft.id, patch)}
                        onRemove={() => removeDraft(draft.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {(notice || configQuery.isError || config?.is_ready === false) && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {notice ??
                (configQuery.isError
                  ? "Không tải được cấu hình upload. Kiểm tra kết nối tới API backend."
                  : "Chưa cấu hình Google Drive nên chưa thể tải tài liệu lên.")}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={drafts.length === 0 || !!progress} className="w-full sm:w-32">
              Lưu
            </Button>
          </div>
        </form>
      </div>

      {progress && (
        <BlockingLoader
          title="Đang tải tài liệu lên"
          message="Vui lòng chờ và không thoát trang khi tài liệu chưa tải lên xong."
          progress={progress}
        />
      )}
    </PageShell>
  );
}
