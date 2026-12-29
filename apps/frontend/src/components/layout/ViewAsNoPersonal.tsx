import { Link } from "react-router-dom";

import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/** Thay cho Trang cá nhân khi admin đang View By: chỉ kiểm tra quyền, không mở phần riêng của người được xem */
export function ViewAsNoPersonal() {
  return (
    <PageShell>
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-200">
          <Icon name="lock" className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-xl font-bold text-slate-900">Không mở được trang cá nhân</h1>
        <p className="mt-2 text-sm text-slate-500">
          View By chỉ để kiểm tra người này thấy và dùng được chức năng gì. Thông tin cá nhân và mật khẩu là của riêng họ.
        </p>
        <Link to="/">
          <Button className="mt-6">Về trang chủ</Button>
        </Link>
      </div>
    </PageShell>
  );
}
