import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { blobErrorDetail } from "@/api/documents";
import {
  exportEmployees,
  getPersonnelPermissions,
  listDepartments,
  listEmployees,
  listPositions,
} from "@/api/personnel";
import { PageShell } from "@/components/layout/PageShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { EmployeeDocumentsModal } from "@/features/personnel/components/EmployeeDocumentsModal";
import { EmployeeCardList } from "@/features/personnel/components/EmployeeCardList";
import { EmployeeEditModal } from "@/features/personnel/components/EmployeeEditModal";
import { EmployeeImportModal } from "@/features/personnel/components/EmployeeImportModal";
import { EmployeeFormModal } from "@/features/personnel/components/EmployeeFormModal";
import { EmployeeStatsCards, type QuickFilter } from "@/features/personnel/components/EmployeeStatsCards";
import { EmployeeTable } from "@/features/personnel/components/EmployeeTable";
import { PersonnelAccessModal } from "@/features/personnel/components/PersonnelAccessModal";
import { OrgStructureModal } from "@/features/personnel/components/OrgStructureModal";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { reportError } from "@/lib/errorReporter";
import { useAuthStore } from "@/store/authStore";
import {
  POSITION_LEVEL_LABELS,
  POSITION_LEVELS,
  SORT_LABELS,
  STATUS_LABELS,
  type Employee,
  type EmployeePeriod,
  type EmployeeStatusFilter,
  type PositionLevel,
  type SortBy,
  type SortDir,
} from "@/types/personnel";

const MANAGE_ROLES = ["hr_admin", "system_admin"];

const PAGE_SIZE_OPTIONS = [20, 30, 50];
const SORT_FIELDS = Object.keys(SORT_LABELS) as SortBy[];
/** Giá trị lọc "Chưa có phòng ban" trên URL (?department=none) */
const NO_DEPARTMENT = "none";
/** Giá trị lọc "Chưa có chức danh" (?position=none) */
const NO_POSITION = "none";
const STATUS_FILTER_LABELS: Record<EmployeeStatusFilter, string> = {
  employed: "Chưa nghỉ việc",
  ...STATUS_LABELS,
};
const STATUSES = Object.keys(STATUS_FILTER_LABELS) as EmployeeStatusFilter[];
const PERIODS: EmployeePeriod[] = ["joined_month", "left_month"];
const PERIOD_LABELS: Record<EmployeePeriod, string> = {
  joined_month: "Mới vào tháng này",
  left_month: "Nghỉ việc tháng này",
};

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

/**
 * Toàn bộ trạng thái danh sách (search/trang/sắp xếp) được lưu trong query string của URL
 * (?search=...&page=...&sort_by=...) thay vì chỉ trong React state. Nhờ vậy khi người dùng
 * mở trang chi tiết nhân viên rồi bấm "Quay lại" (browser back / navigate(-1)), URL cũ được
 * khôi phục nguyên vẹn và trang danh sách tự hiển thị lại đúng bộ lọc/trang/sắp xếp trước đó.
 */
export function PersonnelPage() {
  const user = useAuthStore((state) => state.user);
  const canManage = !!user && MANAGE_ROLES.includes(user.role);
  // Admin cấu hình phòng ban / chức danh ngay tại màn này (không còn trang Master Data riêng)
  const isAdmin = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const [showOrgModal, setShowOrgModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [searchParams, setSearchParams] = useSearchParams();

  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  // Chỉ nhận các giá trị có trong lựa chọn; giá trị lạ trên URL -> mặc định
  const pageSizeParam = Number(searchParams.get("page_size"));
  const pageSize = PAGE_SIZE_OPTIONS.includes(pageSizeParam) ? pageSizeParam : 20;
  const sortByParam = searchParams.get("sort_by") as SortBy | null;
  const sortBy: SortBy = sortByParam && SORT_FIELDS.includes(sortByParam) ? sortByParam : "full_name";
  const sortDir: SortDir = searchParams.get("sort_dir") === "desc" ? "desc" : "asc";
  const departmentParam = searchParams.get("department") ?? "";
  const departmentId = Number(departmentParam) || undefined;
  const withoutDepartment = departmentParam === NO_DEPARTMENT;
  const positionParam = searchParams.get("position") ?? "";
  const positionId = Number(positionParam) || undefined;
  const withoutPosition = positionParam === NO_POSITION;
  const levelParam = searchParams.get("level") as PositionLevel | null;
  const level = levelParam && POSITION_LEVELS.includes(levelParam) ? levelParam : undefined;
  const searchFromUrl = searchParams.get("search") ?? "";
  const statusParam = searchParams.get("status") as EmployeeStatusFilter | null;
  const status = statusParam && STATUSES.includes(statusParam) ? statusParam : undefined;
  const periodParam = searchParams.get("period") as EmployeePeriod | null;
  const period = periodParam && PERIODS.includes(periodParam) ? periodParam : undefined;

  const [searchInput, setSearchInput] = useState(searchFromUrl);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [documentsEmployee, setDocumentsEmployee] = useState<Employee | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);

  function updateParams(patch: Record<string, string | number | undefined>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === "") next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );
  }

  // Đẩy từ khóa tìm kiếm (đã debounce) vào URL, đồng thời reset về trang 1.
  useEffect(() => {
    if (debouncedSearch !== searchFromUrl) {
      updateParams({ search: debouncedSearch || undefined, page: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: listDepartments,
    enabled: !!user,
  });

  const { data: positions = [] } = useQuery({
    queryKey: ["positions"],
    queryFn: listPositions,
    enabled: !!user,
  });

  const { data: perms } = useQuery({
    queryKey: ["personnel-permissions"],
    queryFn: getPersonnelPermissions,
    enabled: !!user,
  });

  // Bộ lọc dùng chung cho danh sách và xuất Excel (xuất đúng những gì đang xem, không phân trang)
  const filters = {
    search: searchFromUrl || undefined,
    department_id: withoutDepartment ? undefined : departmentId,
    without_department: withoutDepartment || undefined,
    position_id: withoutPosition ? undefined : positionId,
    without_position: withoutPosition || undefined,
    level,
    status,
    period,
    sort_by: sortBy,
    sort_dir: sortDir,
  };

  const { data, isLoading, isError } = useQuery({
    queryKey: ["employees", { ...filters, page, pageSize }],
    queryFn: () => listEmployees({ ...filters, page, page_size: pageSize }),
    enabled: !!user,
    placeholderData: (previous) => previous,
  });

  async function handleExport() {
    setExporting(true);
    setExportError(null);
    try {
      await exportEmployees(filters);
    } catch (err) {
      reportError(err);
      setExportError((await blobErrorDetail(err)) ?? "Xuất Excel thất bại, vui lòng thử lại.");
    } finally {
      setExporting(false);
    }
  }

  const hasFilter = !!(searchFromUrl || departmentParam || positionParam || level || status || period);

  function handleSortChange(field: SortBy) {
    if (field === sortBy) {
      updateParams({ sort_dir: sortDir === "asc" ? "desc" : "asc", page: undefined });
    } else {
      updateParams({ sort_by: field, sort_dir: "asc", page: undefined });
    }
  }

  if (!user) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Icon name="personnel" className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-xl font-bold text-slate-900">Cần đăng nhập</h1>
          <p className="mt-2 text-sm text-slate-500">
            Bạn cần đăng nhập để xem và quản lý hồ sơ nhân sự.
          </p>
          <Link to="/login">
            <Button className="mt-6">Đăng nhập</Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  const employees = data?.items ?? [];
  const activeFilters = [departmentParam, positionParam, level, status].filter(Boolean).length;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">Hồ sơ nhân sự</h1>
            <p className="text-sm text-slate-500 sm:mt-1">
              {data ? `${data.total} nhân viên` : "Đang tải danh sách nhân viên..."}
            </p>
          </div>
          {/* Điện thoại: chỉ giữ nút chính, việc phụ nằm trong "⋯" */}
          <div className="flex shrink-0 gap-2 sm:hidden">
            {canManage && (
              <Button onClick={() => setShowCreateModal(true)} aria-label="Thêm nhân viên" className="!px-3">
                <Icon name="plus" className="h-4 w-4" />
                Thêm
              </Button>
            )}
            <ActionMenu
              variant="outline"
              title="Hồ sơ nhân sự"
              items={[
                canManage && { icon: "upload", label: "Nhập từ file Excel", onClick: () => setShowImportModal(true) },
                !!perms?.can_export && {
                  icon: "download",
                  label: exporting ? "Đang xuất..." : "Xuất Excel",
                  onClick: handleExport,
                  disabled: exporting || !data?.total,
                },
                isAdmin && { icon: "database", label: "Phòng ban & chức danh", onClick: () => setShowOrgModal(true) },
                isAdmin && { icon: "shield", label: "Phân quyền", onClick: () => setShowAccessModal(true) },
              ]}
            />
          </div>
          <div className="hidden flex-wrap justify-end gap-2 sm:flex">
            {isAdmin && (
              <Button variant="secondary" onClick={() => setShowAccessModal(true)}>
                <Icon name="shield" className="h-4 w-4" />
                Phân quyền
              </Button>
            )}
            {isAdmin && (
              <Button variant="secondary" onClick={() => setShowOrgModal(true)}>
                <Icon name="database" className="h-4 w-4" />
                Phòng ban & chức danh
              </Button>
            )}
            {perms?.can_export && (
              <Button variant="secondary" onClick={handleExport} disabled={exporting || !data?.total}>
                <Icon name={exporting ? "spinner" : "download"} className={`h-4 w-4 ${exporting ? "animate-spin" : ""}`} />
                {exporting ? "Đang xuất..." : "Xuất Excel"}
              </Button>
            )}
            {canManage && (
              <Button variant="secondary" onClick={() => setShowImportModal(true)}>
                <Icon name="upload" className="h-4 w-4" />
                Nhập từ file
              </Button>
            )}
            {canManage && (
              <Button onClick={() => setShowCreateModal(true)}>
                <Icon name="plus" className="h-4 w-4" />
                Thêm nhân viên
              </Button>
            )}
          </div>
        </div>

        {exportError && (
          <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{exportError}</p>
        )}

        <EmployeeStatsCards
          active={{ status, period }}
          onSelect={(filter: QuickFilter) => updateParams({ status: filter.status, period: filter.period, page: undefined })}
        />

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:flex-wrap sm:gap-3 sm:p-4">
            <div className="flex gap-2 sm:contents">
            <div className="relative w-full sm:max-w-sm">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm theo mã NV, họ tên, email, CCCD..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>
            <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
            </div>
            <div className={filterPanelClass(showFilters)}>
            <select
              value={departmentParam}
              onChange={(e) => updateParams({ department: e.target.value || undefined, page: undefined })}
              aria-label="Lọc theo phòng ban"
              className={`${selectClass} sm:w-60`}
            >
              <option value="">Tất cả phòng ban</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value={NO_DEPARTMENT}>Chưa có phòng ban</option>
            </select>
            <select
              value={positionParam}
              onChange={(e) => updateParams({ position: e.target.value || undefined, page: undefined })}
              aria-label="Lọc theo chức danh"
              className={`${selectClass} sm:w-52`}
            >
              <option value="">Tất cả chức danh</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
              <option value={NO_POSITION}>Chưa có chức danh</option>
            </select>
            <select
              value={level ?? ""}
              onChange={(e) => updateParams({ level: e.target.value || undefined, page: undefined })}
              aria-label="Lọc theo Zei Level"
              className={`${selectClass} sm:w-44`}
            >
              <option value="">Tất cả Zei Level</option>
              {POSITION_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {POSITION_LEVEL_LABELS[l]}
                </option>
              ))}
            </select>
            <select
              value={status ?? ""}
              onChange={(e) => updateParams({ status: e.target.value || undefined, page: undefined })}
              aria-label="Lọc theo trạng thái"
              className={`${selectClass} sm:w-48`}
            >
              <option value="">Tất cả trạng thái</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_FILTER_LABELS[s]}
                </option>
              ))}
            </select>
            {/* Mobile không có header bảng để bấm -> chọn sắp xếp qua dropdown */}
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(":");
                updateParams({ sort_by: field, sort_dir: dir, page: undefined });
              }}
              aria-label="Sắp xếp"
              className={`${selectClass} sm:w-52 lg:hidden`}
            >
              {SORT_FIELDS.flatMap((field) =>
                (["asc", "desc"] as SortDir[]).map((dir) => (
                  <option key={`${field}:${dir}`} value={`${field}:${dir}`}>
                    {SORT_LABELS[field]} {dir === "asc" ? "↑" : "↓"}
                  </option>
                )),
              )}
            </select>
            </div>
          </div>

          {period && (
            <div className="flex items-center gap-2 border-b border-slate-200 bg-brand-50/50 px-4 py-2 text-sm text-slate-600">
              Đang lọc: <span className="font-medium text-brand-700">{PERIOD_LABELS[period]}</span>
              <button
                type="button"
                onClick={() => updateParams({ period: undefined, page: undefined })}
                className="ml-1 rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-600"
                title="Bỏ lọc"
              >
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isError && (
            <p className="px-4 py-6 text-center text-sm text-red-600">
              Không tải được danh sách nhân sự. Kiểm tra kết nối tới API backend.
            </p>
          )}

          {!isError && !isLoading && employees.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-400">
              {hasFilter ? "Không tìm thấy nhân viên phù hợp." : "Chưa có nhân viên nào."}
            </p>
          )}

          {employees.length > 0 && (
            <>
              <EmployeeTable
                employees={employees}
                sortBy={sortBy}
                sortDir={sortDir}
                onSortChange={handleSortChange}
                canEdit={isAdmin}
                canViewDetail={!!perms?.can_view_detail}
                onEdit={setEditingEmployee}
              />
              <EmployeeCardList
                employees={employees}
                onViewDocuments={setDocumentsEmployee}
                canViewDetail={!!perms?.can_view_detail}
                canViewFiles={!!perms?.can_view_files}
                canEdit={isAdmin}
                onEdit={setEditingEmployee}
              />
            </>
          )}

          {data && data.total > 0 && (
            <Pagination
              page={page}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              total={data.total}
              onPageChange={(p) => updateParams({ page: p })}
              onPageSizeChange={(size) => updateParams({ page_size: size, page: undefined })}
            />
          )}
        </div>
      </div>

      {showCreateModal && (
        <EmployeeFormModal
          onClose={() => setShowCreateModal(false)}
          onCreated={() => setShowCreateModal(false)}
        />
      )}

      {editingEmployee && (
        <EmployeeEditModal employee={editingEmployee} onClose={() => setEditingEmployee(null)} />
      )}

      {showImportModal && <EmployeeImportModal onClose={() => setShowImportModal(false)} />}

      {showAccessModal && <PersonnelAccessModal onClose={() => setShowAccessModal(false)} />}

      {showOrgModal && <OrgStructureModal onClose={() => setShowOrgModal(false)} />}

      {documentsEmployee && (
        <EmployeeDocumentsModal employee={documentsEmployee} onClose={() => setDocumentsEmployee(null)} />
      )}
    </PageShell>
  );
}
