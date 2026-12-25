"""Seed dữ liệu TEST cho phân hệ Tài liệu văn bản ban hành: 9 nhóm nghiệp vụ, danh mục tài liệu
và tài liệu mẫu kèm file PDF sinh tự động (nội dung giả).

KHÔNG ghi file ra ổ đĩa server. Máy đã cấu hình Google Drive (GOOGLE_*): PDF mẫu được đẩy lên Drive,
xem/tải được như tài liệu thật. Chưa cấu hình: chỉ tạo bản ghi, mở file sẽ báo "chưa có file".

KHÔNG chạy trên production. Chạy tay khi cần:
    docker compose exec backend python scripts/seed_documents.py

Idempotent: nếu đã có nhóm nghiệp vụ mã "CHUNG" (marker của bộ data này) thì bỏ qua.
Nếu DB còn dữ liệu tài liệu từ bản seed cũ (trước khi có nhóm nghiệp vụ), script xóa sạch
tài liệu + danh mục + file PDF cũ rồi seed lại từ đầu.
"""

import io
import os
import sys
import unicodedata
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.common import google_drive
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.document import DEFAULT_CATEGORY_NAME, DocumentCategory, DocumentGroup, DocumentStatus, IssuedDocument

MARKER_GROUP_CODE = "CHUNG"

# (mã, tên, mô tả) - thứ tự trong list = thứ tự hiển thị
GROUPS = [
    ("CHUNG", "Chung", "Văn bản áp dụng cho toàn công ty: quy chế, nội quy, thông báo chung."),
    ("DAOTAO", "Đào tạo", "Chương trình đào tạo, hội nhập và phát triển năng lực nhân viên."),
    ("KETOAN", "Kế toán", "Quy định tài chính, chi tiêu, thanh toán và biểu mẫu kế toán."),
    ("NHANSU", "Nhân sự", "Tuyển dụng, lương thưởng, phúc lợi và chế độ người lao động."),
    ("KINHDOANH", "Kinh doanh", "Chính sách bán hàng, giá, hoa hồng và chăm sóc khách hàng."),
    ("CNTT", "Công nghệ thông tin", "Bảo mật thông tin, sử dụng hệ thống và thiết bị CNTT."),
    ("HANHCHINH", "Hành chính", "Tài sản, văn phòng, công tác phí và thủ tục hành chính."),
    ("PHAPCHE", "Pháp chế", "Hợp đồng mẫu, tuân thủ pháp luật và quy trình pháp lý."),
    ("MARKETING", "Marketing", "Nhận diện thương hiệu, truyền thông và quy trình marketing."),
]

# Danh mục riêng của từng nhóm: mỗi nhóm nhận đủ danh sách này + danh mục mặc định "Khác"
CATEGORIES = [
    ("QC", "Quy chế"),
    ("QD", "Quy định"),
    ("QDINH", "Quyết định"),
    ("TB", "Thông báo"),
    ("BM", "Biểu mẫu"),
    ("HD", "Hướng dẫn"),
]

NEW = DocumentStatus.NEW
APPROVED = DocumentStatus.APPROVED

# (nhóm, danh mục, tên tài liệu, mô tả, tên file, trạng thái, số ngày trước hôm nay)
DOCUMENTS = [
    # Chung
    ("CHUNG", "QC", "Quy chế làm việc nội bộ Zei Group", "Quy định thời gian làm việc, tác phong, trách nhiệm và quyền lợi của người lao động.", "Quy_che_lam_viec_noi_bo_2026.pdf", APPROVED, 210),
    ("CHUNG", "QD", "Nội quy lao động công ty", "Nội quy lao động đã đăng ký với cơ quan quản lý lao động, áp dụng cho toàn bộ nhân viên.", "Noi_quy_lao_dong.pdf", APPROVED, 300),
    ("CHUNG", "TB", "Thông báo lịch nghỉ Tết Nguyên đán 2027", "Lịch nghỉ Tết, phân công trực và kế hoạch bàn giao công việc trước kỳ nghỉ.", "Thong_bao_nghi_Tet_2027.pdf", NEW, 2),
    ("CHUNG", "TB", "Thông báo tổ chức Year End Party 2026", "Thời gian, địa điểm, chương trình và đăng ký tham gia tiệc tất niên.", "Thong_bao_YEP_2026.pdf", APPROVED, 20),
    ("CHUNG", "HD", "Hướng dẫn sử dụng hệ thống HKMedi One", "Hướng dẫn đăng nhập, cập nhật hồ sơ, gửi đơn nghỉ phép và tra cứu tài liệu trên HKMedi One.", "Huong_dan_su_dung_HKMedi_One.pdf", NEW, 0),
    # Đào tạo
    ("DAOTAO", "HD", "Hướng dẫn quy trình onboarding nhân viên mới", "Các bước tiếp nhận, cấp tài khoản, bàn giao thiết bị và đào tạo hội nhập cho nhân viên mới.", "Huong_dan_onboarding.pdf", APPROVED, 75),
    ("DAOTAO", "QD", "Quy định về đào tạo và cam kết đào tạo", "Điều kiện cử đi đào tạo, chi phí công ty hỗ trợ và nghĩa vụ cam kết làm việc sau đào tạo.", "Quy_dinh_dao_tao_cam_ket.pdf", APPROVED, 130),
    ("DAOTAO", "TB", "Kế hoạch đào tạo nội bộ năm 2027", "Lịch các khóa đào tạo kỹ năng mềm, chuyên môn và quản lý dự kiến trong năm 2027.", "Ke_hoach_dao_tao_2027.pdf", NEW, 4),
    ("DAOTAO", "BM", "Mẫu đăng ký tham gia khóa đào tạo", "Biểu mẫu đăng ký khóa học, có xác nhận của quản lý trực tiếp.", "Mau_dang_ky_dao_tao.pdf", APPROVED, 90),
    # Kế toán
    ("KETOAN", "QC", "Quy chế chi tiêu nội bộ", "Định mức chi công tác phí, tiếp khách, văn phòng phẩm và quy trình thanh toán, hoàn ứng.", "Quy_che_chi_tieu_noi_bo_v2.pdf", NEW, 6),
    ("KETOAN", "BM", "Mẫu đề nghị thanh toán / tạm ứng", "Biểu mẫu đề nghị thanh toán, tạm ứng và hoàn ứng chi phí.", "Mau_de_nghi_thanh_toan.pdf", APPROVED, 140),
    ("KETOAN", "HD", "Hướng dẫn xuất và lưu trữ hóa đơn điện tử", "Quy trình yêu cầu xuất hóa đơn VAT, kiểm tra thông tin và lưu trữ chứng từ.", "Huong_dan_hoa_don_dien_tu.pdf", APPROVED, 60),
    ("KETOAN", "QD", "Quy định thời hạn quyết toán chi phí", "Thời hạn nộp chứng từ quyết toán tạm ứng và xử lý khi quá hạn.", "Quy_dinh_quyet_toan_chi_phi.pdf", NEW, 10),
    # Nhân sự
    ("NHANSU", "QC", "Quy chế lương, thưởng và phụ cấp", "Nguyên tắc xây dựng thang bảng lương, cách tính thưởng KPI, thưởng Tết và các khoản phụ cấp.", "Quy_che_luong_thuong_phu_cap.pdf", APPROVED, 180),
    ("NHANSU", "QD", "Quy định làm việc từ xa (remote)", "Điều kiện, quy trình đăng ký và cách đánh giá hiệu quả khi làm việc từ xa.", "Quy_dinh_lam_viec_tu_xa.pdf", NEW, 3),
    ("NHANSU", "QDINH", "Quyết định điều chỉnh mức phụ cấp ăn trưa", "Điều chỉnh mức phụ cấp ăn trưa áp dụng từ tháng 01/2027.", "QD_dieu_chinh_phu_cap_an_trua.pdf", NEW, 1),
    ("NHANSU", "BM", "Mẫu đơn xin nghỉ phép", "Biểu mẫu dùng khi không thể gửi đơn nghỉ phép trên hệ thống.", "Mau_don_xin_nghi_phep.pdf", APPROVED, 250),
    # Kinh doanh
    ("KINHDOANH", "QDINH", "Quyết định bổ nhiệm Trưởng phòng Kinh doanh", "Bổ nhiệm chức danh Trưởng phòng Kinh doanh kể từ ngày 01/07/2026.", "QD_bo_nhiem_TP_Kinh_doanh.pdf", APPROVED, 160),
    ("KINHDOANH", "QD", "Chính sách hoa hồng bán hàng 2027", "Tỷ lệ hoa hồng theo nhóm sản phẩm, điều kiện ghi nhận doanh số và thời điểm chi trả.", "Chinh_sach_hoa_hong_2027.pdf", NEW, 5),
    ("KINHDOANH", "HD", "Quy trình chăm sóc khách hàng sau bán", "Các bước liên hệ, ghi nhận phản hồi và xử lý khiếu nại của khách hàng.", "Quy_trinh_CSKH.pdf", APPROVED, 45),
    # CNTT
    ("CNTT", "QD", "Quy định bảo mật thông tin và an toàn dữ liệu", "Phân loại thông tin, quy tắc sử dụng email, thiết bị cá nhân và xử lý sự cố rò rỉ dữ liệu.", "Quy_dinh_bao_mat_thong_tin.pdf", APPROVED, 120),
    ("CNTT", "HD", "Hướng dẫn cài đặt VPN và email công ty", "Cấu hình VPN để truy cập hệ thống nội bộ từ xa và cài đặt email trên điện thoại.", "Huong_dan_VPN_email.pdf", APPROVED, 35),
    ("CNTT", "QD", "Quy định đặt và đổi mật khẩu tài khoản", "Độ dài, độ phức tạp mật khẩu, chu kỳ đổi và bật xác thực 2 lớp.", "Quy_dinh_mat_khau.pdf", NEW, 8),
    # Hành chính
    ("HANHCHINH", "QD", "Quy định sử dụng tài sản và thiết bị công ty", "Trách nhiệm bảo quản, bàn giao, thu hồi laptop, điện thoại và thiết bị văn phòng.", "Quy_dinh_su_dung_tai_san.pdf", APPROVED, 95),
    ("HANHCHINH", "HD", "Hướng dẫn đặt phòng họp và xe công tác", "Cách đặt lịch phòng họp, đăng ký xe công tác và quy định hủy lịch.", "Huong_dan_dat_phong_hop_xe.pdf", APPROVED, 50),
    ("HANHCHINH", "BM", "Mẫu đề nghị cấp văn phòng phẩm", "Biểu mẫu đề nghị cấp văn phòng phẩm định kỳ hàng tháng.", "Mau_de_nghi_VPP.pdf", NEW, 12),
    # Pháp chế
    ("PHAPCHE", "BM", "Mẫu hợp đồng dịch vụ chuẩn", "Hợp đồng dịch vụ mẫu đã được pháp chế rà soát, dùng cho khách hàng doanh nghiệp.", "Mau_hop_dong_dich_vu.pdf", APPROVED, 110),
    ("PHAPCHE", "HD", "Quy trình rà soát và ký kết hợp đồng", "Các bước trình duyệt, rà soát pháp lý, ký và lưu trữ hợp đồng.", "Quy_trinh_ra_soat_hop_dong.pdf", NEW, 7),
    # Marketing
    ("MARKETING", "HD", "Bộ nhận diện thương hiệu Zei Group", "Quy chuẩn logo, màu sắc, font chữ và cách trình bày ấn phẩm truyền thông.", "Bo_nhan_dien_thuong_hieu.pdf", APPROVED, 200),
    ("MARKETING", "QD", "Quy định đăng bài trên mạng xã hội", "Nguyên tắc nhân viên chia sẻ thông tin công ty và quy trình duyệt nội dung đăng tải.", "Quy_dinh_mang_xa_hoi.pdf", NEW, 9),
]


def _ascii(text: str) -> str:
    """Bỏ dấu tiếng Việt - PDF tối giản dùng font chuẩn Helvetica chỉ hiển thị được ASCII."""
    text = text.replace("đ", "d").replace("Đ", "D")
    normalized = unicodedata.normalize("NFD", text)
    return "".join(c for c in normalized if unicodedata.category(c) != "Mn")


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_pdf(lines: list[str]) -> bytes:
    """Sinh 1 file PDF 1 trang hợp lệ (có bảng xref đúng offset) chứa vài dòng chữ."""
    stream_parts = ["BT", "/F1 18 Tf", "72 760 Td"]
    for i, line in enumerate(lines):
        if i == 1:
            stream_parts.append("/F1 11 Tf")
        stream_parts.append(f"({_pdf_escape(_ascii(line))}) Tj")
        stream_parts.append("0 -22 Td")
    stream_parts.append("ET")
    stream = "\n".join(stream_parts).encode("latin-1")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    ]

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref_pos = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode()
    return bytes(out)


def _clear_old_seed(db) -> None:
    """Xóa dữ liệu tài liệu từ bản seed cũ (chưa có nhóm nghiệp vụ)."""
    old_docs = db.query(IssuedDocument).all()
    for doc in old_docs:
        if doc.drive_file_id:
            try:
                google_drive.delete_file(doc.drive_file_id)
            except google_drive.DriveError as exc:
                print(f"  Không xóa được file Drive {doc.drive_file_id}: {exc}")
        db.delete(doc)
    db.flush()
    db.query(DocumentCategory).delete()
    db.flush()
    if old_docs:
        print(f"Đã xóa {len(old_docs)} tài liệu từ bản seed cũ.")


def main() -> None:
    from app.core.config import settings

    if settings.is_product:
        raise SystemExit("Dữ liệu TEST - không chạy trên product (APP_ENV=product).")
    db = SessionLocal()
    try:
        if db.query(DocumentGroup).filter(DocumentGroup.code == MARKER_GROUP_CODE).first():
            print("Data tài liệu test đã tồn tại (có nhóm CHUNG) - bỏ qua.")
            return

        _clear_old_seed(db)

        groups = {
            code: DocumentGroup(code=code, name=name, description=desc, sort_order=i)
            for i, (code, name, desc) in enumerate(GROUPS, start=1)
        }
        categories = {}
        for group_code, group in groups.items():
            group.categories = [DocumentCategory(name=DEFAULT_CATEGORY_NAME, is_default=True)]
            for cat_code, name in CATEGORIES:
                categories[group_code, cat_code] = DocumentCategory(name=name)
                group.categories.append(categories[group_code, cat_code])
        db.add_all(groups.values())

        use_drive = google_drive.is_configured()
        uploaded: list[str] = []  # id file đã lên Drive - lỗi giữa chừng thì gỡ hết, không để file mồ côi

        now = datetime.now().replace(microsecond=0)
        try:
            for group_code, cat_code, title, description, file_name, doc_status, days_ago in DOCUMENTS:
                drive_file_id, file_url, file_size = None, "", None
                if use_drive:
                    pdf = build_pdf(
                        [
                            title,
                            f"Nhom nghiep vu: {groups[group_code].name} - "
                            f"Danh muc: {categories[group_code, cat_code].name}",
                            description,
                            "HKMedi - tai lieu mau phuc vu moi truong dev (du lieu gia).",
                        ]
                    )
                    stored = google_drive.upload_file(io.BytesIO(pdf), len(pdf), file_name, "application/pdf")
                    uploaded.append(stored.id)
                    drive_file_id, file_url, file_size = stored.id, stored.link, len(pdf)

                created = now - timedelta(days=days_ago, hours=len(title) % 9)
                db.add(
                    IssuedDocument(
                        title=title,
                        description=description,
                        group=groups[group_code],
                        category=categories[group_code, cat_code],
                        file_name=file_name,
                        file_url=file_url,
                        drive_file_id=drive_file_id,
                        file_size=file_size,
                        status=doc_status,
                        created_at=created,
                        updated_at=created,
                    )
                )
            db.commit()
        except Exception:
            db.rollback()
            for file_id in uploaded:
                try:
                    google_drive.delete_file(file_id)
                except google_drive.DriveError:
                    print(f"  File mồ côi trên Drive, cần xóa tay: {file_id}")
            raise

        where = "file PDF trên Google Drive" if use_drive else "CHƯA có file (chưa cấu hình Google Drive)"
        print(
            f"Đã seed {len(GROUPS)} nhóm nghiệp vụ, {len(CATEGORIES) + 1} danh mục mỗi nhóm, "
            f"{len(DOCUMENTS)} tài liệu ({where})."
        )
    finally:
        db.close()


if __name__ == "__main__":
    main()
