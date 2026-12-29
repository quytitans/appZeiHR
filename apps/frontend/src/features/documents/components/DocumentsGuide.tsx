import { UsageGuide, type Guide } from "@/components/ui/UsageGuide";

const VIEWER: Guide = {
  tab: "Người xem",
  steps: [
    { icon: "folder", title: "Chọn nhóm", text: "Mỗi nhóm nghiệp vụ là một thẻ, kèm số tài liệu bên trong." },
    { icon: "search", title: "Tìm tài liệu", text: "Gõ tên tài liệu hoặc tên file, lọc thêm theo danh mục." },
    { icon: "eye", title: "Xem, tải về", text: "Bấm vào tên file để xem ngay trên web, hoặc tải về máy." },
    { icon: "star", title: "Ghim, chia sẻ", text: "Bấm ngôi sao để ghim lên đầu trang này. Sao chép link để gửi đồng nghiệp." },
  ],
  notes: [
    "Bạn chỉ thấy nhóm và tài liệu mình được phân quyền. Thiếu tài liệu cần dùng thì báo Quản trị hệ thống.",
    "Người nhận link phải đăng nhập và có quyền xem thì mới mở được.",
    "Tài liệu có nhãn Tạm khóa thì chưa xem hay tải được, lý do khóa ghi trên nhãn.",
  ],
};

const UPLOADER: Guide = {
  tab: "Người upload",
  steps: [
    { icon: "folder", title: "Vào đúng nhóm", text: "Mở nhóm nghiệp vụ cần thêm tài liệu rồi bấm Upload." },
    { icon: "upload", title: "Chọn file", text: "Chọn được nhiều file một lần. Giới hạn dung lượng và định dạng ghi ngay trên trang." },
    { icon: "edit", title: "Điền thông tin", text: "Kiểm tra tiêu đề, mô tả, chọn danh mục cho từng file rồi bấm Lưu." },
    { icon: "shield", title: "Đặt người xem", text: "Mặc định ai xem được nhóm là xem được. Cần thu hẹp thì bấm Phân quyền xem ở tài liệu." },
  ],
  notes: [
    "Đừng thoát trang khi tài liệu đang tải lên.",
    "Bạn phân quyền và tạm khóa được tài liệu do mình upload.",
    "Sửa thông tin, thay file hoặc xóa tài liệu thì nhờ Quản trị hệ thống.",
  ],
};

const ADMIN: Guide = {
  tab: "Quản trị",
  steps: [
    { icon: "plus", title: "Tạo nhóm", text: "Bấm Thêm nhóm. Vào trong nhóm, mở ô lọc danh mục để thêm, sửa, xóa danh mục." },
    { icon: "shield", title: "Phân quyền nhóm", text: "Chọn phòng ban, chức danh, Zei Level hoặc tài khoản được xem." },
    { icon: "personnel", title: "Giao người upload", text: "Bấm Phân quyền upload để chọn người được đưa tài liệu lên." },
    { icon: "history", title: "Cập nhật, lưu trữ", text: "Sửa, thay file, tạm khóa hoặc xóa tài liệu. Đã xóa thì nằm ở Lưu trữ, khôi phục được." },
  ],
  notes: [
    "Nhóm mới chỉ Quản trị hệ thống và CEO xem được, cho tới khi bạn phân quyền.",
    "Phân quyền riêng cho tài liệu chỉ thu hẹp người xem, không mở cho người ngoài nhóm.",
    "Thay file là xóa vĩnh viễn file cũ, không khôi phục được.",
  ],
};

const ADMIN_GUIDES = [ADMIN, UPLOADER, VIEWER];
const UPLOADER_GUIDES = [UPLOADER, VIEWER];
const VIEWER_GUIDES = [VIEWER];

/** Hướng dẫn sử dụng trang Tài liệu văn bản ban hành, theo quyền của người xem. Đổi quy tắc xem / upload / khóa / xóa
 *  tài liệu thì sửa nội dung ở đây. */
export function DocumentsGuide({ isAdmin, canUpload }: { isAdmin: boolean; canUpload: boolean }) {
  const guides = isAdmin ? ADMIN_GUIDES : canUpload ? UPLOADER_GUIDES : VIEWER_GUIDES;
  return <UsageGuide guides={guides} storageKey="hkmedi-documents-guide-hidden" />;
}
