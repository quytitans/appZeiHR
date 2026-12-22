/**
 * Chính sách mật khẩu - phải khớp `password_policy_errors` ở backend (app/core/security.py).
 * Backend luôn kiểm tra lại, ở đây chỉ để hiện checklist trực tiếp khi gõ.
 */
export const PASSWORD_RULES: { label: string; test: (value: string) => boolean }[] = [
  { label: "Tối thiểu 8 ký tự", test: (v) => v.length >= 8 },
  { label: "Có chữ hoa (A-Z)", test: (v) => /[A-Z]/.test(v) },
  { label: "Có chữ thường (a-z)", test: (v) => /[a-z]/.test(v) },
  { label: "Có chữ số (0-9)", test: (v) => /[0-9]/.test(v) },
  { label: "Có ký tự đặc biệt (vd ! @ # $ %)", test: (v) => /[^A-Za-z0-9]/.test(v) },
];

export function isStrongPassword(value: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(value));
}
