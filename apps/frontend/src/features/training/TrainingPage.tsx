import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Link } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { EXAM_ARCHIVE_INFO_KEY, getExamArchiveInfo, listMyExams, MY_EXAMS_KEY } from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { AccessButton } from "@/components/ui/AccessButton";
import { AppTile } from "@/components/ui/AppTile";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { Icon } from "@/components/ui/Icon";
import { KeyAccessModal } from "@/components/ui/KeyAccessModal";
import { findAccessItem } from "@/config/accessRegistry";
import { MyExams } from "@/features/training/components/MyExams";
import { TRAINING_SECTIONS } from "@/features/training/trainingSections";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useAuthStore } from "@/store/authStore";

/** Người quản lý: các chức năng quản lý + kỳ khảo sát của mình (nếu có). Người khác: chỉ kỳ khảo sát của mình. */
export function TrainingPage() {
  const canManage = useCanManageTraining();
  const { data: exams, isLoading, isError } = useQuery({ queryKey: MY_EXAMS_KEY, queryFn: listMyExams, staleTime: 0 });
  const isAdmin = useAuthStore((state) => !!state.user && ACCESS_ADMIN_ROLES.includes(state.user.role));
  // null = không có quyền xem Lưu trữ -> không hiện ô này
  const { data: archive } = useQuery({ queryKey: EXAM_ARCHIVE_INFO_KEY, queryFn: getExamArchiveInfo, enabled: canManage });
  const [accessOpen, setAccessOpen] = useState(false);

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-4 flex min-h-[2.5rem] items-center justify-between gap-3 sm:mb-6">
          <h1 className="text-xl font-bold text-slate-900">Đào tạo nội bộ</h1>
          {/* Người quản lý vào bằng thẻ Kết quả đánh giá bên dưới */}
          {!canManage && (
            <Link
              to="/training/results"
              className="inline-flex min-h-[2.5rem] shrink-0 items-center gap-2 rounded-lg border border-brand-200 bg-white px-3 text-sm font-medium text-brand-700 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Icon name="chart" className="h-4 w-4" />
              Kết quả của tôi
            </Link>
          )}
        </div>

        {canManage && (
          <>
            {/* Điện thoại: lưới icon cỡ ứng dụng */}
            <div className="grid grid-cols-4 gap-x-1 gap-y-4 rounded-2xl bg-white p-3 pt-4 shadow-sm ring-1 ring-slate-200 sm:hidden">
              {TRAINING_SECTIONS.map((section, index) => (
                <AppTile
                  key={section.path}
                  icon={section.icon}
                  label={section.shortTitle}
                  to={section.path}
                  step={index + 1}
                />
              ))}
              {archive && (
                <AppTile icon="trash" tone="amber" label="Lưu trữ" to="/training/exams/archive" badge={archive.item_count} />
              )}
            </div>
            {/* Máy tính: 3 bước nối bằng mũi tên (từ lg), Lưu trữ tách xuống hàng riêng */}
            <ol className="hidden gap-5 sm:grid sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr] lg:gap-3">
              {TRAINING_SECTIONS.map((section, index) => (
                <Fragment key={section.path}>
                  {index > 0 && (
                    <li aria-hidden className="hidden items-center justify-center lg:flex">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-brand-700 shadow-sm ring-1 ring-brand-100">
                        <Icon name="arrow-right" className="h-4 w-4" />
                      </span>
                    </li>
                  )}
                  <li>
                    <FeatureCard
                      icon={section.icon}
                      title={section.title}
                      description={section.description}
                      to={section.path}
                      step={index + 1}
                    />
                  </li>
                </Fragment>
              ))}
            </ol>
            {archive && (
              <div className="mt-5 hidden gap-5 sm:grid sm:grid-cols-2 lg:grid-cols-3">
                <FeatureCard
                  icon="trash"
                  tone="amber"
                  title="Lưu trữ"
                  description="Kỳ khảo sát và đề thi đã xóa, kết quả vẫn còn."
                  to="/training/exams/archive"
                  actionLabel={`${archive.item_count} mục`}
                  footerAction={
                    isAdmin && (
                      <AccessButton
                        restricted={archive.is_restricted}
                        blocked={archive.is_blocked}
                        defaultTitle="Chỉ Quản trị hệ thống được xem"
                        onClick={() => setAccessOpen(true)}
                      />
                    )
                  }
                />
              </div>
            )}
          </>
        )}

        {/* Người quản lý không được giao đề nào thì ẩn hẳn mục này */}
        {(!canManage || isError || !!exams?.length) && (
          <section className={canManage ? "mt-6 sm:mt-8" : ""}>
            <h2 className="mb-3 font-semibold text-slate-900">
              Bài khảo sát của tôi{exams?.length ? ` (${exams.length})` : ""}
            </h2>
            {isLoading && <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>}
            {isError && (
              <p className="py-10 text-center text-sm text-red-600">Không tải được bài khảo sát. Vui lòng tải lại trang.</p>
            )}
            {exams?.length === 0 && (
              <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
                Bạn chưa được giao kỳ khảo sát nào.
              </p>
            )}
            {!!exams?.length && <MyExams exams={exams} />}
          </section>
        )}
      </div>
      {accessOpen && (
        <KeyAccessModal item={findAccessItem("training-archive")!} onClose={() => setAccessOpen(false)} />
      )}
    </PageShell>
  );
}
