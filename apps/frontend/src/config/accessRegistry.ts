import type { QueryKey } from "@tanstack/react-query";

import type { IconName } from "@/components/ui/Icon";
import { MODULES } from "@/config/modules";

/**
 * Danh mục MỌI quyền lưu theo mã (bảng module_access_*) có nút Phân quyền trong app. Dùng chung cho
 * nút Phân quyền ở từng trang và trang Quản lý phân quyền -> cùng tên gọi, cùng mặc định, cùng danh sách
 * query cần làm mới sau khi lưu. Thêm nút Phân quyền theo mã ở trang mới = thêm 1 mục ở đây.
 * Key PHẢI khớp MODULE_KEYS / SUB_PERMISSION_KEYS ở backend (app/common/access.py).
 */
export interface AccessKeyItem {
  key: string;
  title: string;
  description: string;
  icon: IconName;
  /** Động từ ghép vào câu "... được" trong popup (xem, upload, xuất...) */
  action: string;
  /** Chưa chọn ai = chỉ System Admin (thay vì tất cả) */
  adminOnlyByDefault: boolean;
  /** Câu giải thích thêm trong popup */
  note?: string;
  /** Trang chứa nút Phân quyền gốc của mục này */
  path: string;
  /** Query của các trang hiển thị quyền này - làm mới sau khi lưu ở BẤT KỲ đâu */
  invalidateKeys: QueryKey[];
}

const PERSONNEL_INVALIDATE: QueryKey[] = [["visible-modules"], ["personnel-permissions"], ["employees"]];

/** Quyền phụ của Hồ sơ nhân sự - hiển thị trong popup Phân quyền của trang Hồ sơ nhân sự */
export const PERSONNEL_ACCESS_ITEMS: AccessKeyItem[] = [
  {
    key: "personnel",
    icon: "personnel",
    title: "Xem trang Hồ sơ nhân sự",
    description: "Vào được trang này và xem danh sách cơ bản (họ tên, mã NV, SĐT, phòng ban, trạng thái).",
    adminOnlyByDefault: true,
    action: "xem",
    path: "/personnel",
    invalidateKeys: PERSONNEL_INVALIDATE,
  },
  {
    key: "personnel-detail",
    icon: "users",
    title: "Xem chi tiết hồ sơ",
    description: "Mở trang chi tiết và thấy thông tin cá nhân nhạy cảm: CCCD, ngày sinh, địa chỉ, ngân hàng, MST, BHXH...",
    adminOnlyByDefault: true,
    action: "xem",
    path: "/personnel",
    invalidateKeys: PERSONNEL_INVALIDATE,
  },
  {
    key: "personnel-files",
    icon: "documents",
    title: "Xem file đính kèm",
    description: "Xem trước, tải về hợp đồng, phụ lục, tài liệu của nhân sự. HR cần quyền này để upload file.",
    adminOnlyByDefault: true,
    action: "xem",
    path: "/personnel",
    invalidateKeys: PERSONNEL_INVALIDATE,
  },
  {
    key: "personnel-export",
    icon: "download",
    title: "Xuất Excel",
    description: "Xuất danh sách nhân sự theo bộ lọc đang xem. Cột nhạy cảm chỉ có khi có thêm quyền xem chi tiết.",
    adminOnlyByDefault: true,
    action: "xuất",
    path: "/personnel",
    invalidateKeys: PERSONNEL_INVALIDATE,
  },
];

/** Quyền phụ của Tài liệu văn bản ban hành (nút Phân quyền trên trang chọn nhóm) */
export const DOCUMENT_ACCESS_ITEMS: AccessKeyItem[] = [
  {
    key: "documents-upload",
    icon: "upload",
    title: "Upload tài liệu",
    description: "Tải tài liệu mới lên các nhóm nghiệp vụ mà người đó xem được.",
    adminOnlyByDefault: true,
    action: "upload",
    path: "/documents",
    invalidateKeys: [["document-upload-config"]],
  },
  {
    key: "documents-archive",
    icon: "trash",
    title: "Xem Lưu trữ",
    description: "Xem nhóm và tài liệu đã xóa. Khôi phục / xóa vĩnh viễn vẫn chỉ Quản trị hệ thống.",
    adminOnlyByDefault: true,
    action: "xem",
    path: "/documents",
    invalidateKeys: [["document-archive"]],
  },
];

/** Quyền phụ của Đào tạo nội bộ (nút Phân quyền ở thẻ và trang Lưu trữ kỳ khảo sát, đề thi) */
export const TRAINING_ACCESS_ITEMS: AccessKeyItem[] = [
  {
    key: "training-archive",
    icon: "trash",
    title: "Xem Lưu trữ khảo sát",
    description: "Xem các kỳ khảo sát, đề thi đã xóa. Khôi phục vẫn chỉ Quản trị hệ thống.",
    note: "Chỉ có tác dụng với người đang có quyền quản lý Đào tạo nội bộ.",
    adminOnlyByDefault: true,
    action: "xem",
    path: "/training",
    invalidateKeys: [["exam-archive-info"]],
  },
];

const TRAINING_NOTE = "Người không được chọn vẫn vào được Đào tạo nội bộ nhưng chỉ thấy đề thi được giao cho mình.";

/** Chức năng chính ở trang chủ có nút Phân quyền (trừ mục openToAll). "personnel" dùng chung mục với Hồ sơ nhân sự. */
export const MODULE_ACCESS_ITEMS: AccessKeyItem[] = MODULES.filter((m) => !m.openToAll).map((m) => {
  const personnel = PERSONNEL_ACCESS_ITEMS.find((p) => p.key === m.key);
  if (personnel) return { ...personnel, title: m.title, icon: m.icon };
  if (m.key === "training") {
    return {
      key: m.key,
      title: m.title,
      description: `Toàn quyền với câu hỏi, đề thi, người thi và kết quả. ${TRAINING_NOTE}`,
      note: TRAINING_NOTE,
      icon: m.icon,
      action: "quản lý",
      adminOnlyByDefault: true,
      path: m.path,
      invalidateKeys: [["visible-modules"]],
    };
  }
  return {
    key: m.key,
    title: m.title,
    description: m.description,
    icon: m.icon,
    action: "xem",
    adminOnlyByDefault: !!m.adminOnlyByDefault,
    path: m.path,
    invalidateKeys: [["visible-modules"]],
  };
});

/** Mục theo mã -> cấu hình (để popup ở mọi nơi dùng cùng thông số) */
export function findAccessItem(key: string): AccessKeyItem | undefined {
  return [...MODULE_ACCESS_ITEMS, ...PERSONNEL_ACCESS_ITEMS, ...DOCUMENT_ACCESS_ITEMS, ...TRAINING_ACCESS_ITEMS].find((i) => i.key === key);
}
