import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { EXAM_ARCHIVE_INFO_KEY, EXAMS_KEY, getExamArchiveInfo, listExams, listSurveys, SURVEYS_KEY } from "@/api/exams";
import { PageShell } from "@/components/layout/PageShell";
import { AccessButton } from "@/components/ui/AccessButton";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { KeyAccessModal } from "@/components/ui/KeyAccessModal";
import { Pagination } from "@/components/ui/Pagination";
import { findAccessItem } from "@/config/accessRegistry";
import { formatDateTime } from "@/features/documents/format";
import { ExamKindBadge } from "@/features/training/components/ExamKindBadge";
import { ExamStatusBadge } from "@/features/training/components/ExamStatusBadge";
import { useCanManageTraining } from "@/features/training/useCanManageTraining";
import { useExamActions } from "@/features/training/useExamActions";
import { surveyPath } from "@/features/training/components/SurveyTable";
import { useSurveyActions } from "@/features/training/useSurveyActions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getErrorDetail } from "@/lib/errors";
import { useAuthStore } from "@/store/authStore";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

type Tab = "surveys" | "exams";
const TABS: { key: Tab; label: string }[] = [
  { key: "surveys", label: "Kỳ khảo sát" },
  { key: "exams", label: "Đề thi" },
];

/** Kỳ khảo sát và đề thi đã xóa: xem lại, System Admin khôi phục được. Quyền xem cấu hình riêng (training-archive).
 *  Xóa 1 kỳ thì các đề đi theo kỳ (không hiện riêng ở tab Đề thi), khôi phục kỳ là các đề về theo. */
export function ExamArchivePage() {
  const canManage = useCanManageTraining();
  const isAdmin = useAuthStore((state) => !!state.user && ACCESS_ADMIN_ROLES.includes(state.user.role));
  const actions = useExamActions();
  const surveyActions = useSurveyActions();
  const [tab, setTab] = useState<Tab>("surveys");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [accessOpen, setAccessOpen] = useState(false);

  const info = useQuery({ queryKey: EXAM_ARCHIVE_INFO_KEY, queryFn: getExamArchiveInfo, enabled: canManage });
  const params = { archived: true, search: search || undefined, page, page_size: pageSize };
  const exams = useQuery({
    queryKey: [...EXAMS_KEY, params],
    queryFn: () => listExams(params),
    enabled: canManage && !!info.data && tab === "exams",
    placeholderData: (previous) => previous,
  });
  const surveys = useQuery({
    queryKey: [...SURVEYS_KEY, params],
    queryFn: () => listSurveys(params),
    enabled: canManage && !!info.data && tab === "surveys",
    placeholderData: (previous) => previous,
  });
  const { data, isLoading, error } = tab === "exams" ? exams : surveys;

  const lastPage = data ? Math.max(1, Math.ceil(data.total / pageSize)) : page;
  useEffect(() => {
    if (page > lastPage) setPage(lastPage);
  }, [page, lastPage]);

  if (!canManage || info.data === null) return <Navigate to="/training" replace />;

  const failed = error ?? info.error;
  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to="/training"
          className="inline-flex min-h-[2.5rem] items-center gap-1 text-sm font-medium text-brand-700 hover:underline sm:min-h-0"
        >
          <Icon name="chevron-left" className="h-4 w-4" />
          Đào tạo nội bộ
        </Link>
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6 sm:mt-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">Lưu trữ</h1>
            <p className="text-sm text-slate-500 sm:mt-1">Kỳ khảo sát, đề thi đã xóa. Kết quả thi vẫn xem được ở Kết quả đánh giá.</p>
          </div>
          {isAdmin && info.data && (
            <AccessButton
              restricted={info.data.is_restricted}
              blocked={info.data.is_blocked}
              defaultTitle="Chỉ Quản trị hệ thống được xem"
              onClick={() => setAccessOpen(true)}
            />
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
            <div role="tablist" aria-label="Loại mục đã xóa" className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:w-64">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => {
                    setTab(t.key);
                    setPage(1);
                  }}
                  className={`min-h-[2.5rem] rounded-lg px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    tab === t.key ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-brand-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:max-w-sm">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                maxLength={200}
                placeholder={tab === "exams" ? "Tìm theo mã, tên đề thi" : "Tìm theo mã, tên kỳ khảo sát"}
                aria-label={tab === "exams" ? "Tìm theo mã, tên đề thi" : "Tìm theo mã, tên kỳ khảo sát"}
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>
          </div>
          {failed && !data && (
            <p className="px-4 py-10 text-center text-sm text-red-600">
              {getErrorDetail(failed) ?? "Không tải được Lưu trữ. Vui lòng tải lại trang."}
            </p>
          )}
          {!failed && (info.isLoading || isLoading) && (
            <p className="px-4 py-10 text-center text-sm text-slate-500">Đang tải...</p>
          )}
          {data?.total === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              {search
                ? "Không tìm thấy mục phù hợp."
                : tab === "exams"
                  ? "Chưa có đề thi nào bị xóa riêng lẻ."
                  : "Chưa có kỳ khảo sát nào bị xóa."}
            </p>
          )}
          <ul className="divide-y divide-slate-100">
            {tab === "surveys" &&
              surveys.data?.items.map((survey) => (
                <li key={survey.id} className="flex items-center gap-2 pr-3 sm:pr-4">
                  <Link
                    to={surveyPath(survey)}
                    className="min-w-0 flex-1 px-3 py-3 hover:bg-brand-50/40 active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 sm:px-4"
                  >
                    <span className="block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{survey.name}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="tabular-nums">{survey.code}</span>
                      <ExamKindBadge kind={survey.kind} />
                      <ExamStatusBadge status={survey.status} />
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {survey.kind === "practice"
                        ? `${survey.criteria_count} tiêu chí · ${survey.evaluation_count} lượt đánh giá`
                        : `${survey.exam_count} đề · ${survey.candidate_count} người thi`}{" "}
                      ·{" "}
                      {survey.archived_by_name ?? "Không rõ ai"} xóa lúc {formatDateTime(survey.archived_at!)}
                    </span>
                  </Link>
                  {isAdmin && (
                    <Button variant="secondary" onClick={() => surveyActions.restore(survey)} className="shrink-0 !px-3">
                      <Icon name="refresh" className="h-4 w-4 max-sm:hidden" />
                      Khôi phục
                    </Button>
                  )}
                </li>
              ))}
            {tab === "exams" && exams.data?.items.map((exam) => (
              <li key={exam.id} className="flex items-center gap-2 pr-3 sm:pr-4">
                <Link
                  to={`/training/exams/${exam.id}`}
                  className="min-w-0 flex-1 px-3 py-3 hover:bg-brand-50/40 active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 sm:px-4"
                >
                  <span className="block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{exam.name}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="tabular-nums">{exam.code}</span>
                    <ExamKindBadge kind={exam.kind} />
                    <span className="tabular-nums">Kỳ {exam.survey.code}</span>
                    <span className="min-w-0 max-w-full truncate">{exam.category.name}</span>
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {exam.question_count} câu · {exam.archived_by_name ?? "Không rõ ai"} xóa lúc{" "}
                    {formatDateTime(exam.archived_at!)}
                  </span>
                </Link>
                {isAdmin && (
                  <Button variant="secondary" onClick={() => actions.restore(exam)} className="shrink-0 !px-3">
                    <Icon name="refresh" className="h-4 w-4 max-sm:hidden" />
                    Khôi phục
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {data && data.total > 0 && (
            <Pagination
              page={page}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              total={data.total}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          )}
        </div>
      </div>
      {accessOpen && <KeyAccessModal item={findAccessItem("training-archive")!} onClose={() => setAccessOpen(false)} />}
      {actions.dialogs}
      {surveyActions.dialogs}
    </PageShell>
  );
}
