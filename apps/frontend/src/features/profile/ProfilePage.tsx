import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

import { getMyProfile } from "@/api/auth";
import { deleteMyAvatar, uploadMyAvatar } from "@/api/personnel";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AvatarEditor } from "@/features/personnel/components/AvatarEditor";
import { DocumentList } from "@/features/personnel/components/DocumentList";
import { EmployeeAvatar } from "@/features/personnel/components/EmployeeAvatar";
import { EmployeeDocumentsModal } from "@/features/personnel/components/EmployeeDocumentsModal";
import { LevelBadge } from "@/features/personnel/components/LevelBadge";
import { StatusBadge } from "@/features/personnel/components/StatusBadge";
import { formatDate } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { APPROVAL_LEVEL_LABELS, ROLE_LABELS } from "@/types/auth";
import {
  GENDER_LABELS,
  POSITION_LEVEL_LABELS,
  PROBATION_STATUS_LABELS,
  SOCIAL_INSURANCE_STATUS_LABELS,
  type EmployeeDocument,
} from "@/types/personnel";
import { AdminAccountsSection } from "@/features/profile/AdminAccountsSection";
import { ChangePasswordForm } from "@/features/profile/ChangePasswordForm";

/** "2 năm 3 tháng" tính từ ngày vào làm đến hôm nay */
function formatTenure(startDate: string | null): string | null {
  if (!startDate) return null;
  const start = new Date(startDate);
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  if (months < 0) return "chưa đến ngày vào làm";
  if (months === 0) return "dưới 1 tháng";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} năm` : "", rest ? `${rest} tháng` : ""].filter(Boolean).join(" ");
}

function Card({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-semibold text-slate-900">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name={icon} className="h-4 w-4" />
        </span>
        {title}
      </h2>
      <dl className="divide-y divide-slate-100 px-5">{children}</dl>
    </section>
  );
}

function Field({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_1fr] gap-3 py-2.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className={`min-w-0 break-words ${empty ? "text-slate-300" : "font-medium text-slate-800"}`}>
        {empty ? "Chưa cập nhật" : value}
        {!empty && hint && <span className="ml-1.5 font-normal text-slate-400">{hint}</span>}
      </dd>
    </div>
  );
}

/** CCCD chỉ hiện 4 số cuối, bấm để xem đủ (tránh lộ khi chia sẻ màn hình) */
function MaskedId({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="tabular-nums">{shown ? value : `${"•".repeat(Math.max(0, value.length - 4))}${value.slice(-4)}`}</span>
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className="rounded text-xs font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        {shown ? "Ẩn" : "Hiện"}
      </button>
    </span>
  );
}

/** Đổi mật khẩu - thu gọn mặc định, chỉ mở form khi bấm nút "Đổi mật khẩu" */
function PasswordSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 px-5 py-3.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name="lock" className="h-4 w-4" />
        </span>
        <h2 className="flex-1 text-sm font-semibold text-slate-900">Mật khẩu</h2>
        <Button type="button" variant={open ? "ghost" : "secondary"} onClick={() => setOpen((v) => !v)} className="py-1.5">
          {open ? "Đóng" : "Đổi mật khẩu"}
        </Button>
      </div>
      {open && (
        <div className="max-w-xl border-t border-slate-100 px-5 py-5">
          <ChangePasswordForm />
        </div>
      )}
    </section>
  );
}

/** Trang cá nhân (/me) - mở từ nút ảnh đại diện + tên ở header. Xem toàn bộ hồ sơ + tự đổi mật khẩu; sửa hồ sơ do admin thực hiện. */
export function ProfilePage() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [viewingDocument, setViewingDocument] = useState<EmployeeDocument | null>(null);
  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ["my-profile"],
    queryFn: getMyProfile,
    enabled: !!user,
  });

  if (!user) {
    return (
      <PageShell>
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <h1 className="text-xl font-bold text-slate-900">Cần đăng nhập</h1>
          <Link to="/login">
            <Button className="mt-6">Đăng nhập</Button>
          </Link>
        </div>
      </PageShell>
    );
  }

  const employee = profile?.employee ?? null;
  const displayName = employee?.full_name || (profile?.username ?? user.username);
  const tenure = formatTenure(employee?.start_date ?? null);

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        {isLoading && <p className="py-16 text-center text-sm text-slate-400">Đang tải thông tin cá nhân...</p>}
        {isError && (
          <p className="py-16 text-center text-sm text-red-600">Không tải được thông tin cá nhân. Vui lòng thử lại.</p>
        )}

        {profile && (
          <>
            {/* Ảnh bìa + avatar + tên */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="relative h-28 bg-gradient-to-r from-brand-800 via-brand-700 to-brand-500 sm:h-32">
                <svg className="absolute inset-0 h-full w-full opacity-10" aria-hidden="true">
                  <defs>
                    <pattern id="profile-dots" width="18" height="18" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1.5" fill="white" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#profile-dots)" />
                </svg>
              </div>
              <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-6">
                {employee ? (
                  <AvatarEditor
                    compact
                    fullName={displayName}
                    employeeId="me"
                    avatarVersion={employee.avatar_version}
                    upload={uploadMyAvatar}
                    remove={deleteMyAvatar}
                    onChanged={() => {
                      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
                      queryClient.invalidateQueries({ queryKey: ["me"] });
                      queryClient.invalidateQueries({ queryKey: ["employees"] });
                    }}
                    sizeRem={6.5}
                    className="-mt-14 sm:-mt-16"
                    avatarClassName="ring-4 ring-white shadow-md"
                  />
                ) : (
                  <EmployeeAvatar
                    fullName={displayName}
                    sizeRem={6.5}
                    className="-mt-14 ring-4 ring-white shadow-md sm:-mt-16"
                  />
                )}
                <div className="min-w-0 flex-1 sm:pb-1">
                  <h1 className="truncate text-2xl font-bold text-slate-900">{displayName}</h1>
                  <p className="mt-1 text-sm text-slate-500">
                    {employee
                      ? [employee.position?.title, employee.department?.name].filter(Boolean).join(" · ") ||
                        "Chưa có chức danh, phòng ban"
                      : "Tài khoản hệ thống"}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {employee && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        Mã NV: {employee.employee_code}
                      </span>
                    )}
                    {employee?.position && <LevelBadge level={employee.position.level} />}
                    {employee && <StatusBadge status={employee.status} />}
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                      {ROLE_LABELS[profile.role]}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {employee ? (
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card title="Công việc" icon="personnel">
                  <Field label="Phòng ban / Team" value={employee.department?.name} />
                  <Field label="Chức danh" value={employee.position?.title} />
                  <Field label="Zei Level" value={employee.position && POSITION_LEVEL_LABELS[employee.position.level]} />
                  <Field
                    label="Quản lý trực tiếp"
                    value={profile.approval_level ? APPROVAL_LEVEL_LABELS[profile.approval_level] : null}
                  />
                  <Field
                    label="Ngày nhận việc"
                    value={employee.start_date && formatDate(employee.start_date)}
                    hint={tenure && `· ${tenure}`}
                  />
                  <Field
                    label="Thử việc"
                    value={
                      employee.probation_status
                        ? PROBATION_STATUS_LABELS[employee.probation_status]
                        : employee.status === "probation" && PROBATION_STATUS_LABELS.in_progress
                    }
                    hint={employee.probation_end_date && `· đến ${formatDate(employee.probation_end_date)}`}
                  />
                  <Field
                    label="Số HĐLĐ"
                    value={employee.contract_number}
                    hint={employee.contract_signed_date && `· ký ${formatDate(employee.contract_signed_date)}`}
                  />
                  <Field label="Ngày tái ký HĐLĐ" value={employee.contract_renewal_date && formatDate(employee.contract_renewal_date)} />
                  {employee.status === "terminated" && (
                    <>
                      <Field label="Ngày nghỉ việc" value={employee.termination_date && formatDate(employee.termination_date)} />
                      <Field label="Lý do nghỉ việc" value={employee.termination_reason} />
                    </>
                  )}
                </Card>

                <Card title="Liên hệ" icon="users">
                  <Field label="Số điện thoại" value={employee.phone} />
                  <Field label="Email" value={employee.email} />
                  <Field label="Quê quán/Địa chỉ" value={employee.permanent_address} />
                  <Field label="Link Facebook" value={employee.facebook_url} />
                </Card>

                <Card title="Thông tin cá nhân" icon="shield">
                  <Field label="Giới tính" value={employee.gender && GENDER_LABELS[employee.gender]} />
                  <Field label="Ngày sinh" value={employee.date_of_birth && formatDate(employee.date_of_birth)} />
                  <Field label="CCCD" value={employee.national_id && <MaskedId value={employee.national_id} />} />
                  <Field
                    label="Ngày cấp CCCD"
                    value={employee.id_issue_date && formatDate(employee.id_issue_date)}
                    hint={employee.id_issue_place && `· ${employee.id_issue_place}`}
                  />
                  <Field label="Chuyên môn nghiệp vụ" value={employee.major} />
                </Card>

                <Card title="Bảo hiểm & ngân hàng" icon="database">
                  <Field
                    label="Trạng thái BHXH"
                    value={employee.social_insurance_status && SOCIAL_INSURANCE_STATUS_LABELS[employee.social_insurance_status]}
                    hint={employee.social_insurance_start_date && `· từ ${formatDate(employee.social_insurance_start_date)}`}
                  />
                  <Field
                    label="Số tài khoản ngân hàng"
                    value={employee.bank_account_number && <MaskedId value={employee.bank_account_number} />}
                    hint={employee.bank_name && `· ${employee.bank_name}`}
                  />
                </Card>

                <Card title="Tài khoản" icon="key">
                  <Field label="Tài khoản đăng nhập" value={profile.username} />
                  <Field label="Vai trò" value={ROLE_LABELS[profile.role]} />
                </Card>

                <section className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
                  <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-semibold text-slate-900">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <Icon name="documents" className="h-4 w-4" />
                    </span>
                    Hồ sơ đính kèm
                    <span className="font-normal text-slate-400">({employee.documents.length})</span>
                  </h2>
                  {employee.documents.length === 0 ? (
                    <p className="px-5 py-4 text-sm text-slate-400">Chưa có tài liệu nào (hợp đồng, phụ lục...).</p>
                  ) : (
                    <div className="p-3">
                      <DocumentList documents={employee.documents} onSelect={setViewingDocument} employeeId={employee.id} />
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card title="Tài khoản" icon="key">
                  <Field label="Tài khoản đăng nhập" value={profile.username} />
                  <Field label="Vai trò" value={ROLE_LABELS[profile.role]} />
                </Card>
                <p className="self-start rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">
                  Tài khoản này chưa gắn với hồ sơ nhân viên nào nên không có thông tin công việc và cá nhân.
                </p>
              </div>
            )}

            {profile.is_primary_admin && <AdminAccountsSection />}

            <PasswordSection />

            {employee && viewingDocument && (
              <EmployeeDocumentsModal
                employee={employee}
                initialDocument={viewingDocument}
                onClose={() => setViewingDocument(null)}
              />
            )}

            <p className="mt-6 flex items-center gap-2 text-sm text-slate-500">
              <Icon name="lock" className="h-4 w-4 shrink-0 text-slate-400" />
              Thông tin chưa đúng? Liên hệ Quản trị hệ thống để cập nhật hồ sơ.
            </p>
          </>
        )}
        {/* Ngoài khối profile: không tải được hồ sơ vẫn đăng xuất được. Từ sm trở lên nút nằm trên Header */}
        <Button
          variant="secondary"
          className="mt-6 w-full sm:hidden"
          onClick={() => {
            logout();
            navigate("/");
          }}
        >
          <Icon name="logout" className="h-4 w-4" />
          Đăng xuất
        </Button>
      </div>
    </PageShell>
  );
}
