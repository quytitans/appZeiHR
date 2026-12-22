/**
 * Avatar mặc định của mọi nhân viên (chưa có chức năng tải ảnh riêng): hình người cách điệu theo
 * màu thương hiệu. Dùng chung ở danh sách, trang chi tiết, header và trang cá nhân.
 */
export function EmployeeAvatar({
  fullName,
  sizeRem = 2.25,
  className = "",
}: {
  fullName: string;
  sizeRem?: number;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={`Ảnh đại diện của ${fullName}`}
      title={fullName}
      className={`relative flex shrink-0 overflow-hidden rounded-full bg-gradient-to-b from-brand-100 to-brand-200 ring-1 ring-brand-200/70 ${className}`}
      style={{ height: `${sizeRem}rem`, width: `${sizeRem}rem` }}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full text-brand-700" aria-hidden="true">
        <circle cx="32" cy="25" r="11" fill="currentColor" opacity="0.8" />
        <path d="M9 64c0-14.4 10.3-23 23-23s23 8.6 23 23z" fill="currentColor" opacity="0.8" />
      </svg>
    </span>
  );
}
