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
  if (!canView) return <span className={`text-slate-900 ${className}`}>{fullName}</span>;
  return (
    <Link to={`/personnel/${employeeId}`} className={`text-brand-700 hover:text-brand-800 hover:underline ${className}`}>
      {fullName}
    </Link>
  );
}
