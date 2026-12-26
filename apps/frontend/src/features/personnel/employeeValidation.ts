import { toIsoDate } from "@/components/ui/DateInput";
import type { EmployeeFormValues } from "@/types/personnel";

/**
 * Trường bắt buộc của hồ sơ nhân sự (user chốt). Phải khớp EMPLOYEE_REQUIRED_FIELDS + check_required_field ở
 * backend (app/modules/personnel/schemas.py) - sửa thì sửa cả 2 nơi. Zei Level cũng bắt buộc nhưng tự lấy theo Chức danh.
 * Xếp theo thứ tự trên form để đưa tới ô sai đầu tiên.
 */
export const REQUIRED_EMPLOYEE_FIELDS = {
  department_id: "Phòng ban / Team",
  full_name: "Họ và tên",
  position_id: "Chức danh",
  gender: "Giới tính",
  date_of_birth: "Ngày sinh",
  phone: "Số điện thoại",
  national_id: "CCCD",
  permanent_address: "Quê quán/Địa chỉ",
} satisfies Partial<Record<keyof EmployeeFormValues, string>>;

export type RequiredEmployeeField = keyof typeof REQUIRED_EMPLOYEE_FIELDS;
export type EmployeeFormErrors = Partial<Record<keyof EmployeeFormValues, string>>;

export const isRequiredField = (key: string): key is RequiredEmployeeField => key in REQUIRED_EMPLOYEE_FIELDS;

const SELECT_FIELDS = new Set<string>(["department_id", "position_id", "gender"]);
const MIN_BIRTH_YEAR = 1930;
const MIN_AGE = 15;

/** Khoảng ngày sinh hợp lệ (ISO): từ 1930 và đủ 15 tuổi tính tới hôm nay */
function birthDateRange(): { min: string; max: string } {
  const today = new Date();
  return {
    min: `${MIN_BIRTH_YEAR}-01-01`,
    max: toIsoDate(new Date(today.getFullYear() - MIN_AGE, today.getMonth(), today.getDate())),
  };
}

/** Bỏ khoảng trắng, dấu chấm..., đổi +84 / 84 thành 0 - giống normalize_phone ở backend */
function isValidPhone(value: string): boolean {
  if (!/^[\d\s.()+-]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  return /^0\d{9}$/.test(digits) || /^84\d{9}$/.test(digits);
}

/** Lỗi của từng ô trên form; {} = hợp lệ */
export function validateEmployeeForm(form: EmployeeFormValues): EmployeeFormErrors {
  const errors: EmployeeFormErrors = {};
  for (const [key, label] of Object.entries(REQUIRED_EMPLOYEE_FIELDS) as [RequiredEmployeeField, string][]) {
    if (!form[key].trim()) errors[key] = `${SELECT_FIELDS.has(key) ? "Chưa chọn" : "Chưa nhập"} ${label}`;
  }
  const name = form.full_name.trim();
  if (name && (/\d/.test(name) || !/\p{L}/u.test(name))) errors.full_name = "Họ và tên chỉ gồm chữ, không có số";
  const { min, max } = birthDateRange();
  if (form.date_of_birth && form.date_of_birth < min) errors.date_of_birth = `Năm sinh phải từ ${MIN_BIRTH_YEAR}`;
  if (form.date_of_birth > max) errors.date_of_birth = `Chưa đủ ${MIN_AGE} tuổi, kiểm tra lại`;
  const phone = form.phone.trim();
  if (phone && !isValidPhone(phone)) errors.phone = "Số điện thoại cần 10 số, bắt đầu bằng 0";
  const nationalId = form.national_id.replace(/[\s.-]/g, "");
  if (nationalId && !/^(\d{9}|\d{12})$/.test(nationalId)) {
    errors.national_id = `CCCD cần 12 số (CMND cũ 9 số)${/^\d+$/.test(nationalId) ? `, đang có ${nationalId.length} số` : ""}`;
  }
  // Không bắt buộc, nhưng có nhập thì phải đúng dạng
  const email = form.email.trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = "Email chưa đúng, vd ten@gmail.com";
  const days = form.probation_days.trim();
  if (days && !(/^\d+$/.test(days) && Number(days) <= 3650)) errors.probation_days = "Số ngày từ 0 đến 3650";
  const url = form.records_url.trim();
  if (url && !/^https?:\/\/\S+$/.test(url)) errors.records_url = "Link phải bắt đầu bằng http:// hoặc https://";
  return errors;
}
