import { useState } from "react";

import { toast } from "@/lib/toast";
import type { EmployeeFormValues } from "@/types/personnel";
import { validateEmployeeForm, type EmployeeFormErrors } from "./employeeValidation";

/** Lỗi máy chủ báo về -> ô tương ứng trên form */
const SERVER_ERROR_FIELDS: [RegExp, keyof EmployeeFormValues][] = [
  [/Số điện thoại/, "phone"],
  [/CCCD/, "national_id"],
  [/Phòng ban/, "department_id"],
  [/Chức danh/, "position_id"],
  [/Zei Level/, "level"],
  [/Họ và tên/, "full_name"],
  [/Ngày sinh/, "date_of_birth"],
  [/Giới tính/, "gender"],
  [/Quê quán/, "permanent_address"],
];

function focusField(key: string) {
  // Đợi React vẽ xong dòng lỗi rồi mới cuộn
  requestAnimationFrame(() => {
    const element = document.getElementById(key);
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
    element?.focus({ preventScroll: true });
  });
}

/**
 * Kiểm tra form Thêm / Sửa hồ sơ: ô nào rời đi rồi (hoặc đã bấm Lưu) mới hiện lỗi, sửa đúng thì lỗi tự mất.
 * showAll = hiện hết ngay từ đầu (form Sửa: thấy luôn hồ sơ cũ còn thiếu gì).
 */
export function useEmployeeFormValidation(form: EmployeeFormValues, { showAll = false } = {}) {
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(showAll);
  /** Lỗi từ máy chủ, gắn với đúng giá trị đã gửi: đổi giá trị thì hết lỗi */
  const [server, setServer] = useState<{ key: keyof EmployeeFormValues; value: unknown; message: string } | null>(null);

  const found = validateEmployeeForm(form);
  const errors: EmployeeFormErrors = {};
  for (const [key, message] of Object.entries(found) as [keyof EmployeeFormValues, string][]) {
    if (all || touched.has(key)) errors[key] = message;
  }
  if (server && form[server.key] === server.value) errors[server.key] ??= server.message;

  return {
    errors,
    touch: (key: string) => setTouched((prev) => (prev.has(key) ? prev : new Set(prev).add(key))),
    /** Gọi khi bấm Lưu: false = còn ô sai, đã báo và đưa tới ô đầu tiên */
    check(): boolean {
      setAll(true);
      const invalid = Object.entries(found);
      if (!invalid.length) return true;
      toast.error(invalid.length === 1 ? invalid[0][1] : `Còn ${invalid.length} ô chưa nhập hoặc chưa đúng, xem các ô viền đỏ`);
      focusField(invalid[0][0]);
      return false;
    },
    showServerError(message: string) {
      toast.error(message);
      const key = SERVER_ERROR_FIELDS.find(([pattern]) => pattern.test(message))?.[1];
      if (!key) return;
      setServer({ key, value: form[key], message });
      focusField(key);
    },
  };
}
