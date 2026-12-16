import { useQuery } from "@tanstack/react-query";

import { listDocumentGroups } from "@/api/documents";
import { PageShell } from "@/components/layout/PageShell";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { DocumentsLoginRequired } from "@/features/documents/components/DocumentsLoginRequired";
import { useAuthStore } from "@/store/authStore";

/** Màn đầu của Tài liệu văn bản ban hành: chọn nhóm nghiệp vụ, bấm vào mới tới bảng tài liệu. */
export function DocumentsPage() {
  const user = useAuthStore((state) => state.user);

  const { data: groups = [], isLoading, isError } = useQuery({
    queryKey: ["document-groups"],
    queryFn: listDocumentGroups,
    enabled: !!user,
  });

  if (!user) return <DocumentsLoginRequired />;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-baseline justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Tài liệu văn bản ban hành</h1>
            <p className="mt-1 text-sm text-slate-500">Chọn nhóm nghiệp vụ để xem tài liệu.</p>
          </div>
          {groups.length > 0 && <span className="text-sm text-slate-400">{groups.length} nhóm nghiệp vụ</span>}
        </div>

        {isError && (
          <p className="py-10 text-center text-sm text-red-600">
            Không tải được danh sách nhóm nghiệp vụ. Kiểm tra kết nối tới API backend.
          </p>
        )}
        {isLoading && <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>}
        {!isLoading && !isError && groups.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">Chưa có nhóm nghiệp vụ nào.</p>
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
            />
          ))}
        </div>
      </div>
    </PageShell>
  );
}
