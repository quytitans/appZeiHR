import type { ReactNode } from "react";

import type { CreateEmployeePayload } from "@/api/personnel";
import { DateInput, toIsoDate } from "@/components/ui/DateInput";
import { isRequiredField, type EmployeeFormErrors } from "@/features/personnel/employeeValidation";
import { EmployeeRecordChecklist } from "@/features/personnel/components/EmployeeRecordChecklist";
import {
  GENDER_LABELS,
  POSITION_LEVEL_LABELS,
  PROBATION_STATUS_LABELS,
  SIGNED_STATUS_LABELS,
  SOCIAL_INSURANCE_STATUS_LABELS,
  STATUS_LABELS,
  computeProbationEnd,
  isOnProbation,
  type Department,
  type Employee,
  type EmployeeFormValues,
  type Position,
} from "@/types/personnel";

/** Giá trị rỗng của form - dùng chung cho Thêm mới và Sửa hồ sơ để 2 form luôn đủ trường như nhau */
export const EMPTY_EMPLOYEE_FORM: EmployeeFormValues = {
  full_name: "",
  national_id: "",
  gender: "",
  date_of_birth: "",
  phone: "",
  email: "",
  department_id: "",
  position_id: "",
  start_date: "",
  permanent_address: "",
  id_issue_date: "",
  id_issue_place: "",
  bank_account_number: "",
  bank_name: "",
  major: "",
  facebook_url: "",
  probation_days: "",
  probation_end_date: "",
  probation_status: "",
  probation_contract_status: "",
  contract_signed_date: "",
  contract_number: "",
  contract_renewal_date: "",
  last_salary_raise_date: "",
  current_salary: "",
  social_insurance_status: "",
  social_insurance_start_date: "",
  hs_national_id: "",
  hs_resume: "",
  hs_health_certificate: "",
  hs_degree: "",
  hs_birth_certificate: "",
  hs_residence: "",
  hs_job_application: "",
  hs_extra: [],
  notes: "",
  records_note: "",
  records_url: "",
  status: "active",
  termination_date: "",
  termination_reason: "",
};

export function employeeToFormValues(employee: Employee): EmployeeFormValues {
  const text = (value: string | null) => value ?? "";
  const numberText = (value: number | null) => (value === null ? "" : String(value));
  return {
    full_name: employee.full_name,
    national_id: text(employee.national_id),
    gender: employee.gender ?? "",
    date_of_birth: text(employee.date_of_birth),
    phone: text(employee.phone),
    email: text(employee.email),
    department_id: employee.department_id ? String(employee.department_id) : "",
    position_id: employee.position_id ? String(employee.position_id) : "",
    start_date: text(employee.start_date),
    permanent_address: text(employee.permanent_address),
    id_issue_date: text(employee.id_issue_date),
    id_issue_place: text(employee.id_issue_place),
    bank_account_number: text(employee.bank_account_number),
    bank_name: text(employee.bank_name),
    major: text(employee.major),
    facebook_url: text(employee.facebook_url),
    probation_days: numberText(employee.probation_days),
    probation_end_date: text(employee.probation_end_date),
    probation_status: employee.probation_status ?? "",
    probation_contract_status: employee.probation_contract_status ?? "",
    contract_signed_date: text(employee.contract_signed_date),
    contract_number: text(employee.contract_number),
    contract_renewal_date: text(employee.contract_renewal_date),
    last_salary_raise_date: text(employee.last_salary_raise_date),
    current_salary: numberText(employee.current_salary),
    social_insurance_status: employee.social_insurance_status ?? "",
    social_insurance_start_date: text(employee.social_insurance_start_date),
    hs_national_id: employee.hs_national_id ?? "",
    hs_resume: employee.hs_resume ?? "",
    hs_health_certificate: employee.hs_health_certificate ?? "",
    hs_degree: employee.hs_degree ?? "",
    hs_birth_certificate: employee.hs_birth_certificate ?? "",
    hs_residence: employee.hs_residence ?? "",
    hs_job_application: employee.hs_job_application ?? "",
    hs_extra: employee.hs_extra ?? [],
    notes: text(employee.notes),
    records_note: text(employee.records_note),
    records_url: text(employee.records_url),
    status: employee.status === "terminated" ? "terminated" : "active",
    termination_date: text(employee.termination_date),
    termination_reason: text(employee.termination_reason),
  };
}

/** Form -> payload API (trường trống gửi null), dùng cho cả tạo mới và sửa. */
export function formToEmployeePayload(form: EmployeeFormValues): CreateEmployeePayload {
  const text = (value: string) => value.trim() || null;
  const number = (value: string) => (value === "" ? null : Number(value));
  const terminated = form.status === "terminated";
  return {
    full_name: form.full_name.trim(),
    national_id: text(form.national_id),
    gender: form.gender || null,
    date_of_birth: form.date_of_birth || null,
    phone: text(form.phone),
    email: text(form.email),
    department_id: form.department_id ? Number(form.department_id) : null,
    position_id: form.position_id ? Number(form.position_id) : null,
    start_date: form.start_date || null,
    permanent_address: text(form.permanent_address),
    id_issue_date: form.id_issue_date || null,
    id_issue_place: text(form.id_issue_place),
    bank_account_number: text(form.bank_account_number),
    bank_name: text(form.bank_name),
    major: text(form.major),
    facebook_url: text(form.facebook_url),
    probation_days: number(form.probation_days),
    probation_end_date: computeProbationEnd(form.start_date, form.probation_days) || form.probation_end_date || null,
    probation_status: form.probation_status || null,
    probation_contract_status: form.probation_contract_status || null,
    contract_signed_date: form.contract_signed_date || null,
    contract_number: text(form.contract_number),
    contract_renewal_date: form.contract_renewal_date || null,
    last_salary_raise_date: form.last_salary_raise_date || null,
    current_salary: number(form.current_salary),
    social_insurance_status: form.social_insurance_status || null,
    social_insurance_start_date: form.social_insurance_start_date || null,
    hs_national_id: form.hs_national_id || null,
    hs_resume: form.hs_resume || null,
    hs_health_certificate: form.hs_health_certificate || null,
    hs_degree: form.hs_degree || null,
    hs_birth_certificate: form.hs_birth_certificate || null,
    hs_residence: form.hs_residence || null,
    hs_job_application: form.hs_job_application || null,
    hs_extra: form.hs_extra.length > 0 ? form.hs_extra : null,
    notes: text(form.notes),
    records_note: text(form.records_note),
    records_url: text(form.records_url),
    status: form.status,
    termination_date: terminated ? form.termination_date || null : null,
    termination_reason: terminated ? text(form.termination_reason) : null,
  };
}

interface EmployeeFormFieldsProps {
  form: EmployeeFormValues;
  update: <K extends keyof EmployeeFormValues>(key: K, value: EmployeeFormValues[K]) => void;
  departments: Department[];
  positions: Position[];
  disabled?: boolean;
  /** Lỗi từng ô (useEmployeeFormValidation) */
  errors?: EmployeeFormErrors;
  /** Rời 1 ô: từ đó mới hiện lỗi của ô */
  onTouch?: (key: string) => void;
}

const inputClass =
  "w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
const okClass = "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30";
const errorClass = "border-red-400 focus:border-red-500 focus:ring-red-500/30";
const errorId = (id: string) => `${id}-error`;
const labelClass = "mb-1 block text-xs font-medium text-slate-600";
const sectionTitleClass = "mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400";

/** alignTop: khối có ô bắt buộc, nhãn ngắn - căn trên để câu lỗi dưới 1 ô không đẩy lệch ô bên cạnh */
function Section({ title, alignTop, children }: { title: string; alignTop?: boolean; children: ReactNode }) {
  return (
    <div>
      <h3 className={sectionTitleClass}>{title}</h3>
      <div className={`grid grid-cols-2 gap-x-3 gap-y-3 sm:items-start sm:gap-4 lg:grid-cols-3 ${alignTop ? "items-start" : "items-end"}`}>{children}</div>
    </div>
  );
}

/** Trên điện thoại: các ô ngắn này xếp 2 ô 1 hàng cho form đỡ dài (xếp theo cặp đứng cạnh nhau), ô khác chiếm cả hàng */
const HALF_ON_PHONE = new Set([
  "position_id", "position_level",
  "gender", "date_of_birth",
  "national_id", "id_issue_date",
  "start_date", "probation_days",
  "probation_status", "probation_contract_status",
  "contract_signed_date", "contract_number",
  "contract_renewal_date", "last_salary_raise_date",
  "current_salary", "social_insurance_status",
  "status", "termination_date",
  "bank_account_number", "bank_name",
]);

function Field({ id, label, hint, wide, required, error, children }: { id: string; label: string; hint?: ReactNode; wide?: boolean; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className={wide ? "col-span-full" : HALF_ON_PHONE.has(id) ? undefined : "max-sm:col-span-2"}>
      <label className={labelClass} htmlFor={id}>
        {label}
        {required && <span className="text-red-600" aria-hidden="true"> *</span>}
      </label>
      {children}
      {error && (
        <p id={errorId(id)} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

/** "15000000" -> "15.000.000" */
function formatThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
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
  errors = {},
  onTouch,
}: EmployeeFormFieldsProps) {
  /** Thuộc tính chung của mọi ô nhập: viền đỏ + đọc được lỗi bằng trình đọc màn hình */
  const control = (key: keyof EmployeeFormValues) => ({
    onBlur: () => onTouch?.(key),
    "aria-required": isRequiredField(key) || undefined,
    "aria-invalid": !!errors[key],
    "aria-describedby": errors[key] ? errorId(key) : undefined,
    className: `${inputClass} ${errors[key] ? errorClass : okClass}`,
  });
  const field = (key: keyof EmployeeFormValues) => ({ id: key, required: isRequiredField(key), error: errors[key] });
  const terminated = form.status === "terminated";
  const computedProbationEnd = computeProbationEnd(form.start_date, form.probation_days);
  const probationEnd = computedProbationEnd || form.probation_end_date;
  const position = positions.find((p) => String(p.id) === form.position_id);
  const onProbation = isOnProbation(form);
  const probationOverdue = onProbation && !!probationEnd && probationEnd < toIsoDate(new Date());

  /** Ô nhập chữ gắn với 1 trường của form */
  const text = (
    key: TextKey,
    label: string,
    { hint, wide, ...props }: { type?: string; placeholder?: string; maxLength?: number; inputMode?: "numeric" | "tel"; min?: number; max?: number; disabled?: boolean; hint?: ReactNode; wide?: boolean } = {},
  ) => (
    <Field {...field(key)} label={label} hint={hint} wide={wide}>
      <input
        id={key}
        value={form[key]}
        onChange={(e) => update(key, e.target.value as never)}
        {...control(key)}
        {...props}
        disabled={disabled || props.disabled}
      />
    </Field>
  );

  const textarea = (key: TextKey, label: string) => (
    <Field {...field(key)} label={label} wide>
      <textarea
        id={key}
        rows={2}
        maxLength={5000}
        disabled={disabled}
        value={form[key]}
        onChange={(e) => update(key, e.target.value as never)}
        {...control(key)}
      />
    </Field>
  );

  const date = (key: TextKey, label: string, inactive = false) => (
    <Field {...field(key)} label={label}>
      <div onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onTouch?.(key)}>
        <DateInput
          error={!!errors[key]}
          errorId={errorId(key)}
          id={key}
          label={label}
          disabled={disabled || inactive}
          value={form[key]}
          onChange={(value) => update(key, value as never)}
          inputClassName="py-2"
        />
      </div>
    </Field>
  );

  /** Ô chọn từ danh sách [giá trị, nhãn]; allowEmpty = có lựa chọn trống */
  const select = (key: TextKey, label: string, options: [string, string][], allowEmpty = true, hint?: ReactNode) => (
    <Field {...field(key)} label={label} hint={hint}>
      <select
        id={key}
        disabled={disabled}
        value={form[key]}
        onChange={(e) => update(key, e.target.value as never)}
        {...control(key)}
      >
        {allowEmpty && <option value="">{isRequiredField(key) ? "— Chọn —" : "— Không chọn —"}</option>}
        {options.map(([value, optionLabel]) => (
          <option key={value} value={value}>
            {optionLabel}
          </option>
        ))}
      </select>
    </Field>
  );

  // Tên trường theo đúng dòng tiêu đề của file danh sách nhân sự công ty
  return (
    <div className="space-y-6">
      {onTouch && (
        <p className="-mb-2 text-xs text-slate-500">
          Ô có dấu <span className="font-semibold text-red-600">*</span> là bắt buộc.
        </p>
      )}
      <Section title="Thông tin nhân sự" alignTop>
        {select("department_id", "Phòng ban / Team", departments.map((d) => [String(d.id), d.name]))}
        {text("full_name", "Họ và tên", { maxLength: 255 })}
        {select("position_id", "Chức danh", positions.map((p) => [String(p.id), p.title]))}
        <Field id="position_level" label="Zei Level" required>
          <input
            id="position_level"
            readOnly
            disabled
            value={position ? POSITION_LEVEL_LABELS[position.level] : "Theo chức danh"}
            title="Tự lấy theo chức danh. Đổi Zei Level ở Phòng ban & chức vụ"
            className={`${inputClass} ${okClass}`}
          />
        </Field>
        {select("gender", "Giới tính", Object.entries(GENDER_LABELS))}
        {date("date_of_birth", "Ngày sinh")}
        {text("phone", "Số điện thoại", { type: "tel", inputMode: "tel", maxLength: 30, placeholder: "vd 0901234567" })}
        {text("email", "Email", { type: "email", maxLength: 255, placeholder: "vd ten@gmail.com" })}
        {text("major", "Chuyên môn nghiệp vụ", { maxLength: 255 })}
        {text("national_id", "CCCD", { maxLength: 50, inputMode: "numeric", placeholder: "12 số" })}
        {date("id_issue_date", "Ngày cấp CCCD")}
        {text("id_issue_place", "Nơi cấp CCCD", { maxLength: 255 })}
        {text("permanent_address", "Quê quán/Địa chỉ", { wide: true })}
      </Section>

      <Section title="Nhận việc, thử việc">
        {date("start_date", "Ngày nhận việc")}
        {text("probation_days", "Số ngày thử việc", { type: "number", min: 0, max: 3650 })}
        {computedProbationEnd ? (
          <Field id="probation_end_date" label="Ngày hết thử việc" hint="Tự tính = Ngày nhận việc + Số ngày thử việc">
            <DateInput
              id="probation_end_date"
              label="Ngày hết thử việc"
              disabled
              value={computedProbationEnd}
              onChange={() => undefined}
              inputClassName="py-2"
            />
          </Field>
        ) : (
          date("probation_end_date", "Ngày hết thử việc")
        )}
        {select(
          "probation_status",
          "Trạng thái thử việc",
          Object.entries(PROBATION_STATUS_LABELS),
          true,
          probationOverdue && <span className="text-amber-700">Đã qua ngày hết thử việc, cần chọn Đạt / Không đạt.</span>,
        )}
        {select("probation_contract_status", "Đã ký HĐ thử việc?", Object.entries(SIGNED_STATUS_LABELS))}
      </Section>

      <Section title="HĐLĐ, lương, BHXH">
        {date("contract_signed_date", "Ngày ký HĐLĐ")}
        {text("contract_number", "Số HĐLĐ", { maxLength: 50 })}
        {date("contract_renewal_date", "Ngày tái ký HĐLĐ")}
        {date("last_salary_raise_date", "Ngày được tăng lương gần nhất")}
        <Field id="current_salary" label="Mức lương hiện tại">
          <div className="relative">
            <input
              id="current_salary"
              inputMode="numeric"
              disabled={disabled}
              value={formatThousands(form.current_salary)}
              onChange={(e) => update("current_salary", e.target.value.replace(/\D/g, "").slice(0, 12))}
              className={`${inputClass} ${okClass} pr-12`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">VND</span>
          </div>
        </Field>
        {select("social_insurance_status", "Trạng thái BHXH", Object.entries(SOCIAL_INSURANCE_STATUS_LABELS))}
        {date("social_insurance_start_date", "Ngày bắt đầu đóng BHXH")}
      </Section>

      <Section title="Trạng thái nhân sự">
        {select(
          "status",
          "Trạng thái NS",
          [
            ["active", STATUS_LABELS[onProbation ? "probation" : "active"]],
            ["terminated", STATUS_LABELS.terminated],
          ],
          false,
          !terminated && "Đang làm việc / Đang thử việc tự tính theo phần Nhận việc, thử việc và Ngày ký HĐLĐ.",
        )}
        {date("termination_date", "Ngày nghỉ việc", !terminated)}
        {text("termination_reason", "Lý do nghỉ việc", { maxLength: 2000, disabled: !terminated })}
        <p className={`-mt-2 text-[11px] sm:col-span-full ${terminated ? "text-amber-700" : "text-slate-400"}`}>
          {terminated
            ? "Lưu với trạng thái Đã nghỉ việc, tài khoản đăng nhập của nhân viên sẽ tự bị khóa."
            : "Ngày và lý do nghỉ việc nhập được khi Trạng thái NS là Đã nghỉ việc."}
        </p>
        {textarea("notes", "Ghi chú")}
      </Section>

      <Section title="Ngân hàng, Facebook">
        {text("bank_account_number", "Số tài khoản ngân hàng", { maxLength: 30, inputMode: "numeric" })}
        {text("bank_name", "Ngân hàng", { maxLength: 255 })}
        {text("facebook_url", "Link Facebook", { maxLength: 500, placeholder: "https://www.facebook.com/..." })}
      </Section>

      <div>
        <h3 className={sectionTitleClass}>Hồ sơ giấy tờ</h3>
        <EmployeeRecordChecklist
          form={form}
          disabled={disabled}
          onChange={(key, value) => update(key, value)}
          onExtraChange={(records) => update("hs_extra", records)}
        />
        <div className="mt-4 grid grid-cols-1 gap-4">
          {text("records_url", "Link hồ sơ", { type: "url", maxLength: 500, placeholder: "https://drive.google.com/..." })}
          {/^https?:\/\//.test(form.records_url) && (
            <a
              href={form.records_url}
              target="_blank"
              rel="noopener noreferrer"
              className="-mt-2 w-fit text-xs font-medium text-brand-700 hover:underline"
            >
              Mở thư mục hồ sơ gốc
            </a>
          )}
          {textarea("records_note", "Note")}
        </div>
      </div>
    </div>
  );
}
