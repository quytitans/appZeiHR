import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ACCESS_ADMIN_ROLES, getModuleAccess, getModuleAccessDefault, updateModuleAccess } from "@/api/access";
import {
  DOCUMENT_ARCHIVE_ACCESS_KEY,
  DOCUMENT_UPLOAD_ACCESS_KEY,
  deleteDocumentGroup,
  getDocumentArchiveInfo,
  getUploadConfig,
  listDocumentGroups,
} from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { AccessButton } from "@/components/ui/AccessButton";
import { AccessControlModal } from "@/components/ui/AccessControlModal";
import { Button } from "@/components/ui/Button";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { Icon } from "@/components/ui/Icon";
import { DocumentShortcutsPanel } from "@/features/documents/components/DocumentShortcutsPanel";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { GroupAccessModal } from "@/features/documents/components/GroupAccessModal";
import { GroupFormModal } from "@/features/documents/components/GroupFormModal";
import { MoveToArchiveDialog } from "@/features/documents/components/MoveToArchiveDialog";
import { useAuthStore } from "@/store/authStore";
import type { DocumentGroup } from "@/types/documents";

/** Nút Sửa / Xóa trên thẻ nhóm nghiệp vụ (chỉ admin) */
function GroupActions({ group, onEdit, onDelete }: { group: DocumentGroup; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onEdit}
        title="Sửa nhóm"
        aria-label={`Sửa nhóm ${group.name}`}
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-brand-50 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Icon name="edit" className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        title="Xóa nhóm"
        aria-label={`Xóa nhóm ${group.name}`}
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
      >
        <Icon name="trash" className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Màn đầu của Tài liệu văn bản ban hành: chọn nhóm nghiệp vụ, bấm vào mới tới bảng tài liệu. */
export function DocumentsPage() {
  const user = useAuthStore((state) => state.user);
  // Admin: phân quyền + thêm/sửa/xóa nhóm
  const canManage = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const [accessGroup, setAccessGroup] = useState<DocumentGroup | null>(null);
  const [archiveAccessOpen, setArchiveAccessOpen] = useState(false);
  const [uploadAccessOpen, setUploadAccessOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingGroup, setEditingGroup] = useState<DocumentGroup | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<DocumentGroup | null>(null);

  const { data: groups = [], isLoading, isError } = useQuery({
    queryKey: ["document-groups"],
    queryFn: listDocumentGroups,
    enabled: !!user,
  });

  const { data: archiveInfo } = useQuery({
    queryKey: ["document-archive", "info"],
    queryFn: getDocumentArchiveInfo,
    enabled: !!user,
  });

  const { data: uploadConfig } = useQuery({
    queryKey: ["document-upload-config"],
    queryFn: getUploadConfig,
    enabled: canManage,
  });

  if (!user) return <DocumentsLoginRequired />;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Tài liệu văn bản ban hành</h1>
            <p className="mt-1 text-sm text-slate-500">
              Chọn nhóm nghiệp vụ để xem tài liệu.
              {groups.length > 0 && ` ${groups.length} nhóm nghiệp vụ.`}
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center gap-3">
              {uploadConfig && (
                <AccessButton
                  label="Phân quyền upload"
                  restricted={uploadConfig.is_restricted}
                  blocked={uploadConfig.is_blocked}
                  defaultTitle="Chỉ Quản trị hệ thống được upload"
                  onClick={() => setUploadAccessOpen(true)}
                />
              )}
              <Button type="button" onClick={() => setCreating(true)}>
                <Icon name="plus" className="h-4 w-4" />
                Thêm nhóm
              </Button>
            </div>
          )}
        </div>

        <DocumentShortcutsPanel />

        {isError && (
          <p className="py-10 text-center text-sm text-red-600">
            Không tải được danh sách nhóm nghiệp vụ. Kiểm tra kết nối tới API backend.
          </p>
        )}
        {isLoading && <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>}
        {!isLoading && !isError && groups.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">Chưa có nhóm nghiệp vụ nào bạn được xem.</p>
        )}

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <FeatureCard
              key={group.id}
              icon="folder"
              title={group.name}
              description={group.description ?? ""}
              to={`/documents/${group.id}`}
              actionLabel={`${group.document_count} tài liệu`}
              headerAction={
                canManage ? (
                  <GroupActions
                    group={group}
                    onEdit={() => setEditingGroup(group)}
                    onDelete={() => setDeletingGroup(group)}
                  />
                ) : undefined
              }
              footerAction={
                canManage ? (
                  <AccessButton
                    restricted={group.is_restricted}
                    blocked={group.is_blocked}
                    onClick={() => setAccessGroup(group)}
                  />
                ) : undefined
              }
            />
          ))}
          {archiveInfo && (
            <FeatureCard
              icon="trash"
              tone="amber"
              title="Lưu trữ"
              description="Nhóm nghiệp vụ và tài liệu đã xóa."
              to="/documents/archive"
              actionLabel={`${archiveInfo.item_count} mục`}
              footerAction={
                canManage ? (
                  <AccessButton
                    restricted={archiveInfo.is_restricted}
                    blocked={archiveInfo.is_blocked}
                    defaultTitle="Chỉ Quản trị hệ thống được xem"
                    onClick={() => setArchiveAccessOpen(true)}
                  />
                ) : undefined
              }
            />
          )}
        </div>
      </div>

      {creating && <GroupFormModal onClose={() => setCreating(false)} />}
      {editingGroup && <GroupFormModal group={editingGroup} onClose={() => setEditingGroup(null)} />}
      {deletingGroup && (
        <MoveToArchiveDialog
          kind="nhóm nghiệp vụ"
          name={deletingGroup.name}
          detail={
            deletingGroup.document_count > 0
              ? `${deletingGroup.document_count} tài liệu bên trong cũng được chuyển theo.`
              : undefined
          }
          onDelete={() => deleteDocumentGroup(deletingGroup.id)}
          onClose={() => setDeletingGroup(null)}
        />
      )}
      {uploadAccessOpen && (
        <AccessControlModal
          subjectName="Upload tài liệu"
          action="upload"
          adminOnlyByDefault
          accessQueryKey={["module-access", DOCUMENT_UPLOAD_ACCESS_KEY]}
          loadAccess={() => getModuleAccess(DOCUMENT_UPLOAD_ACCESS_KEY)}
          saveAccess={(rule) => updateModuleAccess(DOCUMENT_UPLOAD_ACCESS_KEY, rule)}
          loadDefault={() => getModuleAccessDefault(DOCUMENT_UPLOAD_ACCESS_KEY)}
          invalidateKeys={[["document-upload-config"]]}
          onClose={() => setUploadAccessOpen(false)}
        />
      )}
      {archiveAccessOpen && (
        <AccessControlModal
          subjectName="Lưu trữ"
          adminOnlyByDefault
          accessQueryKey={["module-access", DOCUMENT_ARCHIVE_ACCESS_KEY]}
          loadAccess={() => getModuleAccess(DOCUMENT_ARCHIVE_ACCESS_KEY)}
          saveAccess={(rule) => updateModuleAccess(DOCUMENT_ARCHIVE_ACCESS_KEY, rule)}
          loadDefault={() => getModuleAccessDefault(DOCUMENT_ARCHIVE_ACCESS_KEY)}
          invalidateKeys={[["document-archive"]]}
          onClose={() => setArchiveAccessOpen(false)}
        />
      )}
      {accessGroup && <GroupAccessModal group={accessGroup} onClose={() => setAccessGroup(null)} />}
    </PageShell>
  );
}
