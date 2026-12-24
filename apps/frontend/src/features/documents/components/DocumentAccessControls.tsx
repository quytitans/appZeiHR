import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  bulkLockDocuments,
  bulkUnlockDocuments,
  bulkUpdateDocumentAccess,
  getDocumentAccess,
  getDocumentAccessOptions,
  lockDocument,
  unlockDocument,
  updateDocumentAccess,
  type BulkResult,
} from "@/api/documents";
import { AccessControlModal } from "@/components/ui/AccessControlModal";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { MultiSelectList, type MultiSelectOption } from "@/components/ui/MultiSelectList";
import { formatDateTime } from "@/features/documents/format";
import { getErrorDetail } from "@/lib/errors";
import type { IssuedDocument } from "@/types/documents";
import { ACCESS_OVERVIEW_KEY } from "@/api/access";

/** Đủ để mở popup phân quyền / khóa - trang Quản lý phân quyền chỉ có id + tên tài liệu */
export type DocumentRef = Pick<IssuedDocument, "id" | "title">;

/*
 * Phân quyền xem & khóa từng tài liệu bên trong 1 nhóm nghiệp vụ. Chỉ System Admin và người upload tài
 * liệu đó thấy các nút này (doc.can_manage). Quy tắc nằm ở backend (documents/router.py):
 * - Danh sách trống = theo nhóm; có chọn = phải xem được nhóm VÀ có chức danh HOẶC tài khoản được chọn.
 * - Khóa: vẫn hiện tên trong danh sách nhưng không xem trước / tải / chia sẻ được.
 */

const OPTIONS_KEY = ["document-access-options"];
const DEFAULT_TEXT = "ai xem được nhóm thì xem được tài liệu này";
const RESTRICTED_TEXT =
  "Chỉ người xem được nhóm VÀ có chức danh HOẶC tài khoản được chọn dưới đây mới xem được tài liệu này. Quản trị hệ thống và người upload luôn xem được.";

/** Làm mới mọi nơi có hiển thị tài liệu (danh sách, số lượng, ghim / xem gần đây, link chia sẻ) */
function useRefreshDocuments() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [["documents"], ["document"], ["document-categories"], ["document-group"], ["document-groups"], ["document-shortcuts"], ACCESS_OVERVIEW_KEY]) {
      queryClient.invalidateQueries({ queryKey: key });
    }
  };
}

function bulkMessage(action: string, result: BulkResult): string {
  const skipped = result.skipped ? ` ${result.skipped} tài liệu bị bỏ qua vì bạn không có quyền.` : "";
  return `Đã ${action} ${result.updated} tài liệu.${skipped}`;
}

/** Nhãn nhỏ cạnh tên tài liệu: Giới hạn (chỉ người quản lý thấy) / Tạm khóa (mọi người thấy) */
export function DocumentStateBadges({ doc }: { doc: IssuedDocument }) {
  return (
    <>
      {doc.is_locked && (
        <span
          title={[
            "Đang tạm khóa",
            doc.lock_reason && `Lý do: ${doc.lock_reason}`,
            doc.can_manage && doc.locked_by_name && `Khóa bởi ${doc.locked_by_name}`,
            doc.locked_at && `lúc ${formatDateTime(doc.locked_at)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700"
        >
          <Icon name="lock" className="h-3 w-3" />
          Tạm khóa
        </span>
      )}
      {doc.can_manage && doc.is_restricted && (
        <span
          title="Tài liệu có danh sách người xem riêng (hẹp hơn nhóm)"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700"
        >
          <Icon name="shield" className="h-3 w-3" />
          Giới hạn
        </span>
      )}
    </>
  );
}

/** Popup phân quyền xem 1 tài liệu (dùng lại AccessControlModal chung, không có "Chặn tất cả") */
export function DocumentAccessModal({ doc, onClose }: { doc: DocumentRef; onClose: () => void }) {
  return (
    <AccessControlModal
      subjectName={doc.title}
      accessQueryKey={["document-access", doc.id]}
      loadAccess={() => getDocumentAccess(doc.id)}
      saveAccess={(rule) => updateDocumentAccess(doc.id, rule)}
      invalidateKeys={[["documents"], ["document"], ["document-categories"], ["document-group"], ["document-groups"], ["document-shortcuts"]]}
      loadOptions={getDocumentAccessOptions}
      optionsQueryKey={OPTIONS_KEY}
      allowBlock={false}
      defaultText={DEFAULT_TEXT}
      restrictedText={RESTRICTED_TEXT}
      onClose={onClose}
    />
  );
}

/** Đặt phân quyền xem cho nhiều tài liệu: ghi đè hoặc thêm vào danh sách cũ của từng tài liệu */
export function BulkDocumentAccessModal({
  docs,
  onDone,
  onClose,
}: {
  docs: IssuedDocument[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const [positionIds, setPositionIds] = useState<Set<number>>(new Set());
  const [userIds, setUserIds] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<"replace" | "add">("replace");
  const [error, setError] = useState<string | null>(null);
  const optionsQuery = useQuery({ queryKey: OPTIONS_KEY, queryFn: getDocumentAccessOptions });

  const nothingSelected = positionIds.size === 0 && userIds.size === 0;
  const mutation = useMutation({
    mutationFn: () =>
      bulkUpdateDocumentAccess({
        document_ids: docs.map((d) => d.id),
        position_ids: [...positionIds],
        user_ids: [...userIds],
        mode,
      }),
    onSuccess: (result) => {
      refresh();
      onDone(bulkMessage(nothingSelected ? "đưa về phân quyền theo nhóm" : "cập nhật phân quyền xem", result));
      onClose();
    },
    onError: (err) => setError(getErrorDetail(err) ?? "Không lưu được phân quyền. Vui lòng thử lại."),
  });

  const positionOptions: MultiSelectOption[] = (optionsQuery.data?.positions ?? []).map((p) => ({ id: p.id, label: p.title }));
  const accountOptions: MultiSelectOption[] = (optionsQuery.data?.accounts ?? []).map((a) => ({
    id: a.id,
    label: a.full_name || a.username,
    hint: [a.full_name ? a.username : null, a.position_title].filter(Boolean).join(" · ") || undefined,
  }));

  const summary =
    mode === "add"
      ? nothingSelected
        ? "Chọn chức danh / tài khoản để thêm vào danh sách xem của từng tài liệu."
        : "Các chức danh / tài khoản được chọn sẽ được THÊM vào danh sách xem hiện có của từng tài liệu."
      : nothingSelected
        ? `Không chọn ai: ${docs.length} tài liệu sẽ về mặc định - ${DEFAULT_TEXT}.`
        : `Danh sách xem của ${docs.length} tài liệu sẽ bị GHI ĐÈ bằng lựa chọn dưới đây (vẫn phải xem được nhóm).`;

  return (
    <Modal
      title={`Phân quyền xem ${docs.length} tài liệu`}
      onClose={onClose}
      size="xl"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button
            onClick={() => {
              setError(null);
              mutation.mutate();
            }}
            disabled={mutation.isPending || optionsQuery.isLoading || (mode === "add" && nothingSelected)}
          >
            {mutation.isPending ? "Đang lưu..." : "Áp dụng"}
          </Button>
        </div>
      }
    >
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        {(
          [
            ["replace", "Ghi đè", "Thay danh sách xem của mọi tài liệu đã chọn"],
            ["add", "Thêm vào", "Giữ danh sách cũ, bổ sung người được chọn"],
          ] as const
        ).map(([value, label, hint]) => (
          <label
            key={value}
            className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm ${
              mode === value ? "border-brand-500 bg-brand-50/60" : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            <input
              type="radio"
              name="bulk-access-mode"
              checked={mode === value}
              onChange={() => setMode(value)}
              className="mt-0.5 accent-brand-700"
            />
            <span>
              <span className="block font-medium text-slate-900">{label}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-800">
        <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{summary}</p>
      </div>

      {optionsQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>
      ) : optionsQuery.isError ? (
        <p className="py-10 text-center text-sm text-red-600">Không tải được danh sách chức danh / tài khoản.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <MultiSelectList
            title="Chức danh"
            options={positionOptions}
            selected={positionIds}
            onChange={setPositionIds}
            placeholder="Lọc chức danh..."
          />
          <MultiSelectList
            title="Tài khoản nhân sự"
            options={accountOptions}
            selected={userIds}
            onChange={setUserIds}
            placeholder="Lọc theo tên, tài khoản, chức danh..."
          />
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </Modal>
  );
}

/** Khóa 1 hoặc nhiều tài liệu - bắt buộc nhập lý do (mọi người xem được tài liệu sẽ thấy lý do này) */
export function LockDocumentsDialog({
  docs,
  onDone,
  onClose,
}: {
  docs: DocumentRef[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const single = docs.length === 1 ? docs[0] : null;

  const mutation = useMutation({
    mutationFn: async (): Promise<string> => {
      if (single) {
        await lockDocument(single.id, reason.trim());
        return `Đã khóa "${single.title}".`;
      }
      return bulkMessage("khóa", await bulkLockDocuments(docs.map((d) => d.id), reason.trim()));
    },
    onSuccess: (message) => {
      refresh();
      onDone(message);
      onClose();
    },
    onError: (err) => setError(getErrorDetail(err) ?? "Không khóa được tài liệu. Vui lòng thử lại."),
  });

  function submit() {
    if (!reason.trim()) {
      setError("Cần nhập lý do khóa.");
      return;
    }
    setError(null);
    mutation.mutate();
  }

  return (
    <Modal
      title={single ? "Tạm khóa tài liệu" : `Tạm khóa ${docs.length} tài liệu`}
      onClose={onClose}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={submit} disabled={mutation.isPending}>
            <Icon name="lock" className="h-4 w-4" />
            {mutation.isPending ? "Đang khóa..." : "Khóa"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          {single ? (
            <>
              <strong className="text-slate-900">{single.title}</strong> vẫn hiện trong danh sách kèm nhãn{" "}
            </>
          ) : (
            <>Các tài liệu đã chọn vẫn hiện trong danh sách kèm nhãn </>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
            <Icon name="lock" className="h-3 w-3" />
            Tạm khóa
          </span>{" "}
          nhưng không ai xem trước, tải về hay mở link chia sẻ được, trừ Quản trị hệ thống và người upload.
        </p>
        <label className="block">
          <span className="font-medium text-slate-700">
            Lý do khóa <span className="text-red-600">*</span>
          </span>
          <textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            rows={3}
            maxLength={1000}
            autoFocus
            placeholder="vd: Đang sửa đổi, chờ ban hành bản mới"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
          />
          <span className="mt-1 block text-xs text-slate-400">Người xem được tài liệu sẽ thấy lý do này.</span>
        </label>
        {error && <p className="text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

/** Mở khóa 1 hoặc nhiều tài liệu (xác nhận bằng ConfirmDialog chuẩn) */
export function UnlockDocumentsDialog({
  docs,
  onDone,
  onClose,
}: {
  docs: DocumentRef[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const [error, setError] = useState<string | null>(null);
  const single = docs.length === 1 ? docs[0] : null;
  const mutation = useMutation({
    mutationFn: async (): Promise<string> => {
      if (single) {
        await unlockDocument(single.id);
        return `Đã mở khóa "${single.title}".`;
      }
      return bulkMessage("mở khóa", await bulkUnlockDocuments(docs.map((d) => d.id)));
    },
    onSuccess: (message) => {
      refresh();
      onDone(message);
      onClose();
    },
    onError: (err) => setError(getErrorDetail(err) ?? "Không mở khóa được. Vui lòng thử lại."),
  });

  return (
    <ConfirmDialog
      icon="lock"
      title={single ? "Mở khóa tài liệu?" : `Mở khóa ${docs.length} tài liệu?`}
      message={
        <>
          {single ? (
            <>
              <strong className="text-slate-700">{single.title}</strong> sẽ mở lại được
            </>
          ) : (
            "Các tài liệu đã chọn sẽ mở lại được"
          )}{" "}
          với mọi người có quyền xem.
          {error && <span className="mt-2 block text-red-600">{error}</span>}
        </>
      }
      confirmLabel="Mở khóa"
      loading={mutation.isPending}
      onConfirm={() => mutation.mutate()}
      onCancel={onClose}
    />
  );
}
