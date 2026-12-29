import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { ACCESS_OVERVIEW_KEY, getAccessOptions, hasTargets, type AccessOptions, type AccessRule, type AccessTargets } from "@/api/access";
import { AccessPickers, NO_SELECTION, isEmptySelection, selectionIds, selectionOf, type AccessSelection } from "@/components/ui/AccessPickers";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { getErrorDetail } from "@/lib/errors";
import { POSITION_LEVEL_LABELS } from "@/types/personnel";

interface AccessControlModalProps {
  /** Tên đối tượng hiển thị trên tiêu đề, vd "Kế toán", "Hồ sơ nhân sự" */
  subjectName: string;
  /** Query key để cache phân quyền hiện tại của đối tượng */
  accessQueryKey: QueryKey;
  loadAccess: () => Promise<AccessRule>;
  saveAccess: (rule: AccessRule) => Promise<AccessRule>;
  /** Query cần làm mới sau khi lưu (vd danh sách đối tượng để cập nhật cờ is_restricted) */
  invalidateKeys: QueryKey[];
  /** Hành động được cấp quyền, ghép vào câu "... được" (mặc định "xem"; vd "upload") */
  action?: string;
  /** Quyền nhạy cảm (vd Lưu trữ, upload): không chọn ai = chỉ Quản trị hệ thống, thay vì tất cả */
  adminOnlyByDefault?: boolean;
  /** Nguồn danh sách phòng ban/chức danh/tài khoản khác /access/options (chỉ admin) - vd người upload tài liệu */
  loadOptions?: () => Promise<AccessOptions>;
  optionsQueryKey?: QueryKey;
  /** false = ẩn nút "Chặn tất cả" (đối tượng không hỗ trợ chặn, vd từng tài liệu) */
  allowBlock?: boolean;
  /** Mệnh đề mô tả khi chưa chọn ai (chữ thường, không dấu chấm), thay câu mặc định "tất cả / chỉ admin" */
  defaultText?: string;
  /** Câu mô tả khi đã chọn, thay câu mặc định */
  restrictedText?: string;
  /** Câu giải thích thêm dưới dòng trạng thái */
  note?: string;
  /** Giá trị "Reset về mặc định" lưu vào, do backend quyết định (vd nhóm tài liệu: chức danh CEO).
   *  Không truyền = mặc định là các danh sách trống. */
  loadDefault?: () => Promise<AccessRule>;
  onClose: () => void;
}

const EMPTY_RULE: AccessRule = { ...selectionIds(NO_SELECTION), is_blocked: false };

const sameItems = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((v) => b.includes(v));
const sameRule = (a: AccessTargets, b: AccessTargets) =>
  sameItems(a.position_ids, b.position_ids) &&
  sameItems(a.user_ids, b.user_ids) &&
  sameItems(a.department_ids, b.department_ids) &&
  sameItems(a.levels, b.levels);

/**
 * Popup "Phân quyền" dùng chung - mẫu ở CLAUDE.md mục "Phân quyền xem theo phòng ban / chức danh /
 * Zei Level / tài khoản". Người dùng xem được khi phòng ban HOẶC chức danh HOẶC Zei Level HOẶC tài khoản của họ được chọn; không chọn gì =
 * tất cả được xem; Reset đưa về trạng thái đó (lưu ngay sau khi xác nhận).
 */
export function AccessControlModal({
  subjectName,
  accessQueryKey,
  loadAccess,
  saveAccess,
  invalidateKeys,
  action = "xem",
  adminOnlyByDefault = false,
  loadOptions = getAccessOptions,
  optionsQueryKey = ["access-options"],
  allowBlock = true,
  defaultText,
  restrictedText,
  note,
  loadDefault,
  onClose,
}: AccessControlModalProps) {
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<AccessSelection>(NO_SELECTION);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);

  const optionsQuery = useQuery({ queryKey: optionsQueryKey, queryFn: loadOptions });
  const accessQuery = useQuery({ queryKey: accessQueryKey, queryFn: loadAccess });
  const defaultQuery = useQuery({
    queryKey: [...(accessQueryKey as unknown[]), "default"],
    queryFn: loadDefault ?? (async () => EMPTY_RULE),
  });
  const defaultRule = defaultQuery.data ?? EMPTY_RULE;
  const defaultHasItems = hasTargets(defaultRule);
  const isBlocked = !!accessQuery.data?.is_blocked;

  useEffect(() => {
    if (accessQuery.data) setSelection(selectionOf(accessQuery.data));
  }, [accessQuery.data]);

  const saveMutation = useMutation({
    mutationFn: saveAccess,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: accessQueryKey });
      // Trang Quản lý phân quyền luôn phản ánh mọi thay đổi, dù lưu từ trang nào
      for (const key of [...invalidateKeys, ACCESS_OVERVIEW_KEY]) queryClient.invalidateQueries({ queryKey: key });
      onClose();
    },
    onError: (err) => {
      setConfirmReset(false);
      setConfirmBlock(false);
      setError(getErrorDetail(err) ?? "Không thể lưu phân quyền. Vui lòng thử lại.");
    },
  });

  const loading = optionsQuery.isLoading || accessQuery.isLoading || defaultQuery.isLoading;
  // Tên phòng ban / chức danh / tài khoản của giá trị mặc định, để nói rõ Reset sẽ về đâu
  const defaultNames = [
    ...defaultRule.department_ids.map((id) => optionsQuery.data?.departments.find((d) => d.id === id)?.name ?? `phòng ban #${id}`),
    ...defaultRule.position_ids.map((id) => optionsQuery.data?.positions.find((p) => p.id === id)?.title ?? `chức danh #${id}`),
    ...defaultRule.levels.map((level) => `Zei Level ${POSITION_LEVEL_LABELS[level]}`),
    ...defaultRule.user_ids.map((id) => {
      const a = optionsQuery.data?.accounts.find((acc) => acc.id === id);
      return a ? (a.full_name || a.username) : `tài khoản #${id}`;
    }),
  ];
  const defaultSummary = defaultHasItems
    ? `chỉ Quản trị hệ thống và ${defaultNames.join(", ")} ${action} được`
    : (defaultText ?? (adminOnlyByDefault ? `chỉ Quản trị hệ thống ${action} được` : `tất cả mọi người đều ${action} được`));
  const savedIsDefault =
    !!accessQuery.data &&
    !accessQuery.data.is_blocked &&
    sameRule(accessQuery.data, defaultRule);
  const selectionIsDefault = sameRule(selectionIds(selection), defaultRule);
  const nothingSelected = isEmptySelection(selection);
  const savedRestricted = !!accessQuery.data && hasTargets(accessQuery.data);

  return (
    <>
      <Modal
        title={`Phân quyền: ${subjectName}`}
        onClose={onClose}
        size="xl"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:whitespace-nowrap max-sm:[&>button]:px-2">
              <Button
                variant="ghost"
                onClick={() => setConfirmReset(true)}
                disabled={saveMutation.isPending || loading || savedIsDefault}
                title={savedIsDefault ? "Đang là phân quyền mặc định" : `Mặc định: ${defaultSummary}`}
              >
                <Icon name="refresh" className="h-4 w-4" />
                Reset về mặc định
              </Button>
              {allowBlock && (
                <Button
                  variant="ghost"
                  onClick={() => setConfirmBlock(true)}
                  disabled={saveMutation.isPending || loading}
                  className={isBlocked ? "!bg-red-50 !text-red-700 hover:!bg-red-100" : ""}
                >
                  <Icon name="lock" className="h-4 w-4" />
                  {isBlocked ? "Đang chặn tất cả" : "Chặn tất cả"}
                </Button>
              )}
            </div>
            <div className="flex gap-2 max-sm:[&>button]:flex-1">
              <Button variant="secondary" onClick={onClose} disabled={saveMutation.isPending}>
                Hủy
              </Button>
              <Button
                onClick={() => {
                  setError(null);
                  saveMutation.mutate({ ...selectionIds(selection), is_blocked: isBlocked });
                }}
                disabled={saveMutation.isPending || loading}
              >
                {saveMutation.isPending && !confirmReset && !confirmBlock ? "Đang lưu..." : "Lưu"}
              </Button>
            </div>
          </div>
        }
      >
        {isBlocked ? (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Đang <strong>chặn hoàn toàn</strong> - không ai {action} được trừ Quản trị hệ thống, bất kể phòng ban/chức
              danh/Zei Level/tài khoản chọn bên dưới. Bấm "Đang chặn tất cả" ở góc dưới để bỏ chặn.
            </p>
          </div>
        ) : (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-800">
            <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              {nothingSelected
                ? (defaultText && `Chưa giới hạn riêng: ${defaultText}.`) ?? (adminOnlyByDefault
                  ? `Chưa chọn ai: chỉ Quản trị hệ thống ${action} được.`
                  : `Chưa giới hạn: tất cả mọi người đều ${action} được.`)
                : selectionIsDefault && defaultHasItems
                  ? `Mặc định: ${defaultSummary}.`
                  : restrictedText ?? `Ai thuộc phòng ban, HOẶC có chức danh / Zei Level, HOẶC là tài khoản được chọn dưới đây thì ${action} được - chọn càng nhiều càng nhiều người ${action} được. Quản trị hệ thống luôn ${action} được.`}
              {note && <p className="mt-1">{note}</p>}
            </div>
          </div>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>
        ) : optionsQuery.isError || accessQuery.isError ? (
          <p className="py-10 text-center text-sm text-red-600">Không tải được dữ liệu phân quyền.</p>
        ) : (
          <AccessPickers options={optionsQuery.data} selection={selection} onChange={setSelection} disabled={isBlocked} />
        )}

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </Modal>

      {confirmReset && (
        <ConfirmDialog
          icon="refresh"
          title="Reset phân quyền?"
          message={
            <>
              Phân quyền của <strong className="text-slate-700">{subjectName}</strong> sẽ trở về mặc định
              {savedRestricted && !defaultHasItems ? " (bỏ hết phòng ban, chức danh, Zei Level và tài khoản đã chọn)" : ""}:{" "}
              <span className="font-medium text-brand-700">{defaultSummary}</span>.
            </>
          }
          confirmLabel="Reset"
          loading={saveMutation.isPending}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            setError(null);
            saveMutation.mutate({ ...defaultRule, is_blocked: false });
          }}
        />
      )}

      {confirmBlock && (
        <ConfirmDialog
          icon="lock"
          tone={isBlocked ? "brand" : "danger"}
          title={isBlocked ? "Bỏ chặn?" : "Chặn tất cả?"}
          message={
            isBlocked ? (
              <>
                <strong className="text-slate-700">{subjectName}</strong> sẽ áp dụng lại theo phân quyền phòng ban/chức
                danh/Zei Level/tài khoản bên dưới (hoặc {adminOnlyByDefault ? `chỉ Quản trị hệ thống ${action} được` : `tất cả được ${action}`} nếu chưa chọn gì).
              </>
            ) : (
              <>
                <strong className="text-slate-700">{subjectName}</strong> sẽ bị chặn với{" "}
                <span className="font-medium text-red-700">tất cả mọi người trừ Quản trị hệ thống</span>, bất kể
                phòng ban/chức danh/Zei Level/tài khoản đã chọn.
              </>
            )
          }
          confirmLabel={isBlocked ? "Bỏ chặn" : "Chặn tất cả"}
          loading={saveMutation.isPending}
          onCancel={() => setConfirmBlock(false)}
          onConfirm={() => {
            setError(null);
            saveMutation.mutate({ ...selectionIds(selection), is_blocked: !isBlocked });
          }}
        />
      )}
    </>
  );
}
