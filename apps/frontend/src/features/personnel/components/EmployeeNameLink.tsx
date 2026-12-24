import { Link } from "react-router-dom";

/** Tên nhân viên: có quyền xem chi tiết thì là link sang trang chi tiết, không thì chữ thường */
export function EmployeeNameLink({
  employeeId,
  fullName,
  canView,
  className = "",
}: {
  employeeId: number;
  fullName: string;
  canView: boolean;
  className?: string;
}) {
  // Họ tên chưa bắt buộc: vẫn phải có chữ để bấm vào hồ sơ
  const name = fullName || "(Chưa có họ tên)";
  if (!canView) return <span className={`text-slate-900 ${className}`}>{name}</span>;
  return (
    <Link to={`/personnel/${employeeId}`} className={`text-brand-700 hover:text-brand-800 hover:underline ${className}`}>
      {name}
    </Link>
  );
}
