import { Link, useLocation } from "react-router-dom";

import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

export function DocumentsLoginRequired() {
  // Đăng nhập xong quay lại đúng trang này (vd link chia sẻ tài liệu)
  const location = useLocation();
  return (
    <PageShell>
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon name="documents" className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-xl font-bold text-slate-900">Cần đăng nhập</h1>
        <p className="mt-2 text-sm text-slate-500">Bạn cần đăng nhập để xem tài liệu văn bản ban hành.</p>
        <Link to="/login" state={{ from: `${location.pathname}${location.search}` }}>
          <Button className="mt-6">Đăng nhập</Button>
        </Link>
      </div>
    </PageShell>
  );
}
