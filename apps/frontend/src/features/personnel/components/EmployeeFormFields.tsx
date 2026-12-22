import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";

import { getEmployeeOptions, type CreateEmployeePayload, type UpdateEmployeePayload } from "@/api/personnel";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { ROLE_LABELS, type Role } from "@/types/auth";
import {
  MARITAL_STATUS_LABELS,
  STATUS_LABELS,
  type Department,
  type Employee,
  type EmployeeFormValues,
  type EmployeeStatus,
  type MaritalStatus,
  type Position,
} from "@/types/personnel";

/** Giá trị rỗng của form - dùng chung cho Thêm mới và Sửa hồ sơ để 2 form luôn đủ trường như nhau */
export const EMPTY_EMPLOYEE_FORM: EmployeeFormValues = {
  full_name: "",
  company_email: "",
  national_id: "",
  gender: "",
  date_of_birth: "",
  phone: "",
  personal_email: "",
  address: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
  department_id: "",
  position_id: "",
  manager_id: "",
  start_date: "",
  permanent_address: "",
  id_issue_date: "",
  id_issue_place: "",
  tax_code: "",
  social_insurance_number: "",
  bank_account_number: "",
  bank_name: "",
  education_level: "",
  major: "",
  marital_status: "",
  dependents_count: "",
  status: "active",
  termination_date: "",
  termination_reason: "",
  role: "employee",
};

export function employeeToFormValues(employee: Employee): EmployeeFormValues {
  const text = (value: string | null) => value ?? "";
  return {
    full_name: employee.full_name,
    company_email: text(employee.company_email),
    national_id: text(employee.national_id),
    gender: employee.gender ?? "",
    date_of_birth: text(employee.date_of_birth),
    phone: text(employee.phone),
    personal_email: text(employee.personal_email),
    address: text(employee.address),
    emergency_contact_name: text(employee.emergency_contact_name),
    emergency_contact_phone: text(employee.emergency_contact_phone),
    department_id: employee.department_id ? String(employee.department_id) : "",
    position_id: employee.position_id ? String(employee.position_id) : "",
    manager_id: employee.manager_id ? String(employee.manager_id) : "",
    start_date: text(employee.start_date),
    permanent_address: text(employee.permanent_address),
    id_issue_date: text(employee.id_issue_date),
    id_issue_place: text(employee.id_issue_place),
    tax_code: text(employee.tax_code),
    social_insurance_number: text(employee.social_insurance_number),
    bank_account_number: text(employee.bank_account_number),
    bank_name: text(employee.bank_name),
    education_level: text(employee.education_level),
    major: text(employee.major),
    marital_status: employee.marital_status ?? "",
    dependents_count: employee.dependents_count === null ? "" : String(employee.dependents_count),
    status: employee.status,
    termination_date: text(employee.termination_date),
    termination_reason: text(employee.termination_reason),
    role: "employee", // không dùng ở form sửa (showAccountRole=false) - giữ để khớp type
  };
}

/** Payload sửa hồ sơ: thêm trạng thái (+ ngày, lý do nghỉ việc); bỏ email công ty khi đã khóa. */
export function formToEmployeeUpdatePayload(form: EmployeeFormValues, lockCompanyEmail: boolean): UpdateEmployeePayload {
  const { company_email, ...rest } = formToEmployeePayload(form);
  const terminated = form.status === "terminated";
  return {
    ...rest,
    ...(lockCompanyEmail ? {} : { company_email }),
    status: form.status,
    termination_date: terminated ? form.termination_date || null : null,
    termination_reason: terminated ? form.termination_reason.trim() || null : null,
  };
}

/** Form -> payload API (trường trống gửi null). Không gồm role/status - nơi gọi tự thêm nếu cần. */
export function formToEmployeePayload(form: EmployeeFormValues): Omit<CreateEmployeePayload, "role"> {
  const text = (value: string) => value.trim() || null;
  return {
    full_name: form.full_name.trim(),
    company_email: text(form.company_email),
    national_id: text(form.national_id),
    gender: form.gender || null,
    date_of_birth: form.date_of_birth || null,
    phone: text(form.phone),
    personal_email: text(form.personal_email),
    address: text(form.address),
    emergency_contact_name: text(form.emergency_contact_name),
    emergency_contact_phone: text(form.emergency_contact_phone),
    department_id: form.department_id ? Number(form.department_id) : null,
    position_id: form.position_id ? Number(form.position_id) : null,
    manager_id: form.manager_id ? Number(form.manager_id) : null,
    start_date: form.start_date || null,
    permanent_address: text(form.permanent_address),
    id_issue_date: form.id_issue_date || null,
    id_issue_place: text(form.id_issue_place),
    tax_code: text(form.tax_code),
    social_insurance_number: text(form.social_insurance_number),
    bank_account_number: text(form.bank_account_number),
    bank_name: text(form.bank_name),
    education_level: text(form.education_level),
    major: text(form.major),
    marital_status: form.marital_status || null,
    dependents_count: form.dependents_count === "" ? null : Number(form.dependents_count),
  };
}

/** Nghỉ việc thì phải có ngày nghỉ + lý do (backend cũng kiểm tra). Trả câu báo lỗi hoặc null. */
export function validateEmployeeForm(form: EmployeeFormValues): string | null {
  if (!form.full_name.trim()) return "Họ tên không được để trống.";
  if (form.status === "terminated" && (!form.termination_date || !form.termination_reason.trim())) {
    return "Nhân viên nghỉ việc cần có ngày nghỉ và lý do nghỉ.";
  }
  return null;
}

interface EmployeeFormFieldsProps {
  form: EmployeeFormValues;
  update: <K extends keyof EmployeeFormValues>(key: K, value: EmployeeFormValues[K]) => void;
  departments: Department[];
  positions: Position[];
  disabled?: boolean;
  /** Chỉ bật ở form TẠO MỚI - sửa hồ sơ không đổi vai trò tài khoản đã có qua đây (xem
   * EmployeeAccountSection cho thao tác quản lý tài khoản của nhân viên đã tồn tại). */
  showAccountRole?: boolean;
  /** Form sửa: id nhân viên đang sửa (bỏ khỏi danh sách Quản lý trực tiếp) + hiện ô Trạng thái */
  employeeId?: number;
  /** Email công ty đã là email đăng nhập (nhân viên có tài khoản) -> không cho sửa */
  lockCompanyEmail?: boolean;
}

// system_admin không gán qua form này - chỉ cấp tay (seed/trực tiếp trong DB) cho quản trị hệ thống
const ASSIGNABLE_ROLES: Role[] = ["employee", "line_manager", "hr_admin"];

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
const labelClass = "mb-1 block text-xs font-medium text-slate-600";
const sectionTitleClass = "mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400";

function Section({ title, children, cols = 2 }: { title: string; children: ReactNode; cols?: 2 | 3 }) {
  return (
    <div>
      <h3 className={sectionTitleClass}>{title}</h3>
      <div className={`grid grid-cols-1 gap-4 ${cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>{children}</div>
    </div>
  );
}

function Field({
  id,
  label,
  required,
  hint,
  wide,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={wide ? "sm:col-span-full" : undefined}>
      <label className={labelClass} htmlFor={id}>
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

type TextKey = {
  [K in keyof EmployeeFormValues]: EmployeeFormValues[K] extends string ? K : never;
}[keyof EmployeeFormValues];

export function EmployeeFormFields({
  form,
  update,
  departments,
  positions,
  disabled = false,
  showAccountRole = false,
  employeeId,
  lockCompanyEmail = false,
}: EmployeeFormFieldsProps) {
  const { data: managerOptions = [], isLoading: loadingManagers } = useQuery({
    queryKey: ["employee-options"],
    queryFn: getEmployeeOptions,
    staleTime: 60_000,
  });
  const managers = useMemo(() => managerOptions.filter((m) => m.id !== employeeId), [managerOptions, employeeId]);
  // Quản lý hiện tại đã nghỉ việc (không còn trong danh sách) vẫn phải hiện để không bị mất khi lưu
  const missingManager = form.manager_id && !loadingManagers && !managers.some((m) => String(m.id) === form.manager_id);
  const managerSelectOptions = useMemo(
    () =>
      managers.map((m) => ({
        value: String(m.id),
        label: `${m.full_name} (${m.employee_code})`,
        description: [m.account_email, m.position_title].filter(Boolean).join(" · ") || undefined,
      })),
    [managers],
  );
  const isEdit = employeeId !== undefined;

  /** Ô nhập chữ / ngày gắn với 1 trường của form */
  const input = (key: TextKey, props: { type?: string; placeholder?: string; maxLength?: number; inputMode?: "numeric" | "tel" } = {}) => (
    <input
      id={key}
      disabled={disabled}
      value={form[key] as string}
      onChange={(e) => update(key, e.target.value as never)}
      className={inputClass}
      {...props}
    />
  );

  return (
    <div className="space-y-5">
      <Section title="Thông tin định danh">
        <Field id="full_name" label="Họ và tên" required>
          <input
            id="full_name"
            required
            disabled={disabled}
            value={form.full_name}
            onChange={(e) => update("full_name", e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field id="gender" label="Giới tính">
          <select
            id="gender"
            disabled={disabled}
            value={form.gender}
            onChange={(e) => update("gender", e.target.value as EmployeeFormValues["gender"])}
            className={inputClass}
          >
            <option value="">— Không chọn —</option>
            <option value="male">Nam</option>
            <option value="female">Nữ</option>
            <option value="other">Khác</option>
          </select>
        </Field>
        <Field id="date_of_birth" label="Ngày sinh">
          {input("date_of_birth", { type: "date" })}
        </Field>
        <Field id="national_id" label="Số CCCD/CMND">
          {input("national_id", { maxLength: 50, inputMode: "numeric" })}
        </Field>
        <Field id="id_issue_date" label="Ngày cấp CCCD">
          {input("id_issue_date", { type: "date" })}
        </Field>
        <Field id="id_issue_place" label="Nơi cấp CCCD">
          {input("id_issue_place", { maxLength: 255, placeholder: "vd Cục Cảnh sát QLHC về TTXH" })}
        </Field>
      </Section>

      <Section title="Liên hệ">
        <Field
          id="company_email"
          label="Email công ty"
          hint={
            lockCompanyEmail
              ? "Đang là email đăng nhập của nhân viên nên không sửa được."
              : "Nhập email để tự tạo tài khoản đăng nhập cho nhân viên - để trống thì chưa có tài khoản, có thể tạo sau ở trang chi tiết."
          }
        >
          <input
            id="company_email"
            type="email"
            disabled={disabled || lockCompanyEmail}
            value={form.company_email}
            onChange={(e) => update("company_email", e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field id="phone" label="Số điện thoại">
          {input("phone", { type: "tel" })}
        </Field>
        <Field id="personal_email" label="Email cá nhân">
          {input("personal_email", { type: "email" })}
        </Field>
        {showAccountRole && form.company_email.trim() ? (
          <Field id="role" label="Vai trò tài khoản">
            <select
              id="role"
              disabled={disabled}
              value={form.role}
              onChange={(e) => update("role", e.target.value as Role)}
              className={inputClass}
            >
              {ASSIGNABLE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        <Field id="permanent_address" label="Địa chỉ thường trú" wide>
          {input("permanent_address", { placeholder: "Theo CCCD / hộ khẩu" })}
        </Field>
        <Field id="address" label="Chỗ ở hiện tại" wide>
          {input("address")}
        </Field>
        <Field id="emergency_contact_name" label="Người liên hệ khẩn cấp">
          {input("emergency_contact_name", { placeholder: "vd Nguyễn Văn A (bố)" })}
        </Field>
        <Field id="emergency_contact_phone" label="SĐT liên hệ khẩn cấp">
          {input("emergency_contact_phone", { type: "tel" })}
        </Field>
      </Section>

      <Section title="Công việc" cols={3}>
        <Field id="department_id" label="Phòng ban">
          <select
            id="department_id"
            disabled={disabled}
            value={form.department_id}
            onChange={(e) => update("department_id", e.target.value)}
            className={inputClass}
          >
            <option value="">— Không chọn —</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="position_id" label="Chức vụ">
          <select
            id="position_id"
            disabled={disabled}
            value={form.position_id}
            onChange={(e) => update("position_id", e.target.value)}
            className={inputClass}
          >
            <option value="">— Không chọn —</option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </Field>
        <Field id="start_date" label="Ngày vào làm">
          {input("start_date", { type: "date" })}
        </Field>
        <div className="sm:col-span-2">
          <Field id="manager_id" label="Quản lý trực tiếp" hint="Người duyệt đơn (nghỉ phép...) đầu tiên của nhân viên.">
            <SearchSelect
              id="manager_id"
              disabled={disabled}
              loading={loadingManagers}
              value={form.manager_id}
              onChange={(value) => update("manager_id", value)}
              options={managerSelectOptions}
              emptyLabel="— Không chọn —"
              placeholder="Gõ tên, mã NV hoặc email tài khoản..."
              fallbackLabel={missingManager ? "(Nhân sự đã nghỉ việc)" : ""}
            />
          </Field>
        </div>
        {isEdit && (
          <Field id="status" label="Trạng thái">
            <select
              id="status"
              disabled={disabled}
              value={form.status}
              onChange={(e) => update("status", e.target.value as EmployeeStatus)}
              className={inputClass}
            >
              {(Object.keys(STATUS_LABELS) as EmployeeStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        )}
        {isEdit && form.status === "terminated" && (
          <div className="grid grid-cols-1 gap-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3 sm:col-span-full sm:grid-cols-3">
            <Field id="termination_date" label="Ngày nghỉ việc" required>
              {input("termination_date", { type: "date" })}
            </Field>
            <div className="sm:col-span-2">
              <Field
                id="termination_reason"
                label="Lý do nghỉ việc"
                required
                hint="Lưu với trạng thái Đã nghỉ việc, tài khoản đăng nhập của nhân viên sẽ tự bị khóa."
              >
                {input("termination_reason", { maxLength: 2000 })}
              </Field>
            </div>
          </div>
        )}
      </Section>

      <Section title="Thuế, bảo hiểm, ngân hàng">
        <Field id="tax_code" label="Mã số thuế cá nhân">
          {input("tax_code", { maxLength: 20, inputMode: "numeric" })}
        </Field>
        <Field id="social_insurance_number" label="Số sổ BHXH">
          {input("social_insurance_number", { maxLength: 20, inputMode: "numeric" })}
        </Field>
        <Field id="bank_account_number" label="Số tài khoản ngân hàng" hint="Tài khoản nhận lương.">
          {input("bank_account_number", { maxLength: 30, inputMode: "numeric" })}
        </Field>
        <Field id="bank_name" label="Ngân hàng">
          {input("bank_name", { maxLength: 255, placeholder: "vd Vietcombank - CN Hà Nội" })}
        </Field>
      </Section>

      <Section title="Học vấn, gia đình">
        <Field id="education_level" label="Trình độ học vấn">
          {input("education_level", { maxLength: 100, placeholder: "vd Đại học, Thạc sĩ" })}
        </Field>
        <Field id="major" label="Chuyên ngành">
          {input("major", { maxLength: 255 })}
        </Field>
        <Field id="marital_status" label="Tình trạng hôn nhân">
          <select
            id="marital_status"
            disabled={disabled}
            value={form.marital_status}
            onChange={(e) => update("marital_status", e.target.value as MaritalStatus | "")}
            className={inputClass}
          >
            <option value="">— Không chọn —</option>
            {(Object.keys(MARITAL_STATUS_LABELS) as MaritalStatus[]).map((s) => (
              <option key={s} value={s}>
                {MARITAL_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="dependents_count" label="Số người phụ thuộc" hint="Đăng ký giảm trừ gia cảnh.">
          <input
            id="dependents_count"
            type="number"
            min={0}
            max={50}
            disabled={disabled}
            value={form.dependents_count}
            onChange={(e) => update("dependents_count", e.target.value)}
            className={inputClass}
          />
        </Field>
      </Section>
    </div>
  );
}
