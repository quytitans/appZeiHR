import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { fetchEmployeeAvatar } from "@/api/personnel";

/**
 * Ảnh đại diện nhân viên. Có ảnh (avatarVersion) thì tải qua API có đăng nhập rồi hiển thị bằng object
 * URL (ảnh không có link công khai); chưa có ảnh hoặc tải lỗi thì hiện hình người cách điệu theo màu
 * thương hiệu. Dùng chung ở danh sách, trang chi tiết, header và trang cá nhân.
 */
export function EmployeeAvatar({
  fullName,
  sizeRem = 2.25,
  className = "",
  employeeId,
  avatarVersion,
}: {
  fullName: string;
  sizeRem?: number;
  className?: string;
  /** "me" = ảnh của chính người đăng nhập (không cần quyền Hồ sơ nhân sự) */
  employeeId?: number | "me";
  /** null/undefined = chưa có ảnh. Đổi khi đổi ảnh -> tải ảnh mới */
  avatarVersion?: string | null;
}) {
  const enabled = employeeId !== undefined && !!avatarVersion;
  const { data } = useQuery({
    queryKey: ["avatar", employeeId, avatarVersion],
    queryFn: () => fetchEmployeeAvatar(employeeId!),
    enabled,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
  });
  const url = useMemo(() => (enabled && data ? URL.createObjectURL(data) : null), [data, enabled]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  return (
    <span
      role="img"
      aria-label={`Ảnh đại diện của ${fullName}`}
      title={fullName}
      className={`relative flex shrink-0 overflow-hidden rounded-full bg-gradient-to-b from-brand-100 to-brand-200 ring-1 ring-brand-200/70 ${className}`}
      style={{ height: `${sizeRem}rem`, width: `${sizeRem}rem` }}
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <svg viewBox="0 0 64 64" className="h-full w-full text-brand-700" aria-hidden="true">
          <circle cx="32" cy="25" r="11" fill="currentColor" opacity="0.8" />
          <path d="M9 64c0-14.4 10.3-23 23-23s23 8.6 23 23z" fill="currentColor" opacity="0.8" />
        </svg>
      )}
    </span>
  );
}
