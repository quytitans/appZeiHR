import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import {
  DOCUMENT_ARCHIVE_ACCESS_KEY,
  DOCUMENT_UPLOAD_ACCESS_KEY,
  deleteDocumentGroup,
  getDocumentArchiveInfo,
  getUploadConfig,
  listDocumentGroups,
} from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { AccessButton } from "@/components/ui/AccessButton";
import { AppTile } from "@/components/ui/AppTile";
import { KeyAccessModal } from "@/components/ui/KeyAccessModal";
import { findAccessItem } from "@/config/accessRegistry";
import { Button } from "@/components/ui/Button";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { Icon } from "@/components/ui/Icon";
import { ManageSheet } from "@/components/ui/ManageSheet";
import { DocumentShortcutsPanel } from "@/features/documents/components/DocumentShortcutsPanel";
import { DocumentsGuide } from "@/features/documents/components/DocumentsGuide";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { GroupAccessModal } from "@/features/documents/components/GroupAccessModal";
import { GroupFormModal } from "@/features/documents/components/GroupFormModal";
import { MoveToArchiveDialog } from "@/features/documents/components/MoveToArchiveDialog";
import { groupColor } from "@/features/documents/groupColors";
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
        className="rounded-lg p-2 text-slate-400 transition-colors sm:p-1.5 hover:bg-brand-50 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Icon name="edit" className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        title="Xóa nhóm"
        aria-label={`Xóa nhóm ${group.name}`}
        className="rounded-lg p-2 text-slate-400 transition-colors sm:p-1.5 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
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
  const [managing, setManaging] = useState(false);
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
    enabled: !!user,
  });

  if (!user) return <DocumentsLoginRequired />;

  const archiveAccessButton = archiveInfo && canManage && (
    <AccessButton
      restricted={archiveInfo.is_restricted}
      blocked={archiveInfo.is_blocked}
      defaultTitle="Chỉ Quản trị hệ thống được xem"
      onClick={() => setArchiveAccessOpen(true)}
    />
  );

  return (
    <PageShell>
      <div className="mx-auto flex max-w-7xl flex-col px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">Tài liệu văn bản ban hành</h1>
            <p className="text-sm text-slate-500 sm:mt-1">
              <span className="max-sm:hidden">Chọn nhóm nghiệp vụ để xem tài liệu. </span>
              {groups.length > 0 && `${groups.length} nhóm nghiệp vụ`}
            </p>
          </div>
          {canManage && (
            <ActionMenu
              variant="outline"
              className="sm:hidden"
              title="Tài liệu văn bản ban hành"
              items={[
                { icon: "plus", label: "Thêm nhóm nghiệp vụ", onClick: () => setCreating(true) },
                { icon: "edit", label: "Sửa, xóa, phân quyền nhóm", onClick: () => setManaging(true) },
                { icon: "upload", label: "Phân quyền upload", onClick: () => setUploadAccessOpen(true) },
              ]}
            />
          )}
          {canManage && (
            <div className="hidden flex-wrap items-center gap-3 sm:flex">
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

        <DocumentsGuide isAdmin={canManage} canUpload={!!uploadConfig?.can_upload} />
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

        {/* Điện thoại: nhóm là icon cỡ ứng dụng, số ở góc = số tài liệu */}
        {(groups.length > 0 || archiveInfo) && (
          <div className="grid grid-cols-4 gap-x-1 gap-y-4 rounded-2xl bg-white p-3 pt-4 shadow-sm ring-1 ring-slate-200 sm:hidden">
            {groups.map((group) => (
              <AppTile
                key={group.id}
                icon="folder"
                iconClassName={groupColor(group.color).solid}
                label={group.name}
                to={`/documents/${group.id}`}
                badge={group.document_count}
              />
            ))}
            {archiveInfo && (
              <AppTile icon="trash" tone="amber" label="Lưu trữ" to="/documents/archive" badge={archiveInfo.item_count} />
            )}
          </div>
        )}
        <div className="hidden gap-5 sm:grid sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <FeatureCard
              key={group.id}
              compact
              icon="folder"
              colors={groupColor(group.color)}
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
              compact
              icon="trash"
              tone="amber"
              title="Lưu trữ"
              description="Nhóm nghiệp vụ và tài liệu đã xóa."
              to="/documents/archive"
              actionLabel={`${archiveInfo.item_count} mục`}
              footerAction={archiveAccessButton || undefined}
            />
          )}
        </div>
      </div>

      {managing && (
        <ManageSheet
          title="Quản lý nhóm nghiệp vụ"
          onClose={() => setManaging(false)}
          rows={[
            ...groups.map((group) => ({
              key: group.id,
              icon: "folder" as const,
              iconClassName: groupColor(group.color).solid,
              title: group.name,
              description: group.description,
              actions: (
                <>
                  <AccessButton
                    restricted={group.is_restricted}
                    blocked={group.is_blocked}
                    onClick={() => setAccessGroup(group)}
                  />
                  <GroupActions
                    group={group}
                    onEdit={() => setEditingGroup(group)}
                    onDelete={() => setDeletingGroup(group)}
                  />
                </>
              ),
            })),
            ...(archiveAccessButton
              ? [{ key: "archive", icon: "trash" as const, title: "Lưu trữ", actions: archiveAccessButton }]
              : []),
          ]}
        />
      )}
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
        <KeyAccessModal item={findAccessItem(DOCUMENT_UPLOAD_ACCESS_KEY)!} onClose={() => setUploadAccessOpen(false)} />
      )}
      {archiveAccessOpen && (
        <KeyAccessModal
          item={findAccessItem(DOCUMENT_ARCHIVE_ACCESS_KEY)!}
          subjectName="Lưu trữ"
          onClose={() => setArchiveAccessOpen(false)}
        />
      )}
      {accessGroup && <GroupAccessModal group={accessGroup} onClose={() => setAccessGroup(null)} />}
    </PageShell>
  );
}
