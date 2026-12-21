import { Link } from "react-router-dom";

import { PageShell } from "@/components/layout/PageShell";

export function DocumentGroupNotFound() {
  return (
    <PageShell>
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-slate-900">Không tìm thấy nhóm nghiệp vụ</h1>
        <Link to="/documents" className="mt-6 text-sm font-medium text-brand-700 hover:underline">
          ← Quay lại danh sách nhóm nghiệp vụ
        </Link>
      </div>
    </PageShell>
  );
}
