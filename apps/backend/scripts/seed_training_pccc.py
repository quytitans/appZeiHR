"""Seed dữ liệu TEST cho Đào tạo nội bộ: 50 câu hỏi kiến thức phổ thông về phòng cháy chữa cháy vào danh mục
"Phòng cháy chữa cháy" (tự tạo nếu chưa có). KHÔNG chạy trên product.

    docker compose exec backend python scripts/seed_training_pccc.py

Chạy lại an toàn: câu đã có (trùng nội dung) thì bỏ qua.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.config import settings
from app.db.base import Base  # noqa: F401 - nạp toàn bộ model registry trước khi query
from app.db.session import SessionLocal
from app.models.training import Question, QuestionCategory, QuestionDifficulty, QuestionType
from app.modules.training.schemas import QuestionOptionIn
from app.modules.training.service import check_options, content_hash, option_rows, true_false_options

CATEGORY = "Phòng cháy chữa cháy"
S, M, TF = QuestionType.SINGLE, QuestionType.MULTIPLE, QuestionType.TRUE_FALSE
E, MD, H = QuestionDifficulty.EASY, QuestionDifficulty.MEDIUM, QuestionDifficulty.HARD

# (loại, độ khó, nội dung, phương án). Phương án: [(nội dung, đúng?)]; câu Đúng/Sai: True/False là đáp án.
QUESTIONS = [
    # ---- 1 đáp án ----
    (S, E, "Số điện thoại báo cháy, cứu nạn cứu hộ ở Việt Nam là số nào?",
     [("113", False), ("114", True), ("115", False), ("116", False)]),
    (S, E, "Số điện thoại gọi cấp cứu y tế ở Việt Nam là số nào?",
     [("113", False), ("114", False), ("115", True), ("119", False)]),
    (S, E, "Ba yếu tố cần có để xảy ra sự cháy (tam giác lửa) là gì?",
     [("Chất cháy, oxy, nguồn nhiệt", True), ("Chất cháy, nước, gió", False),
      ("Oxy, khí CO2, nguồn điện", False), ("Gỗ, giấy, xăng", False)]),
    (S, E, "Khi phát hiện cháy, việc đầu tiên nên làm là gì?",
     [("Hô to báo cho mọi người xung quanh và báo cháy", True), ("Quay lại phòng lấy tài sản", False),
      ("Đi thang máy xuống tầng trệt", False), ("Mở toang mọi cửa sổ để thoát khói", False)]),
    (S, E, "Khi di chuyển qua khu vực nhiều khói, tư thế đúng là gì?",
     [("Đứng thẳng và chạy thật nhanh", False), ("Cúi thấp người, che mũi miệng bằng khăn ướt", True),
      ("Nín thở và đi giật lùi", False), ("Nằm yên tại chỗ chờ cứu", False)]),
    (S, E, "Ngày Toàn dân phòng cháy và chữa cháy là ngày nào hằng năm?",
     [("4 tháng 10", True), ("2 tháng 9", False), ("19 tháng 5", False), ("1 tháng 6", False)]),
    (S, E, "Biển chỉ dẫn lối thoát nạn thường có màu gì?",
     [("Đỏ", False), ("Vàng", False), ("Xanh lá", True), ("Tím", False)]),
    (S, E, "Khi quần áo đang mặc bị bắt lửa, nên làm gì?",
     [("Chạy thật nhanh để gió dập lửa", False), ("Dừng lại, nằm xuống và lăn tròn để dập lửa", True),
      ("Dùng tay đập liên tục vào ngọn lửa", False), ("Đứng yên chờ người khác giúp", False)]),
    (S, MD, "Bước đầu tiên khi sử dụng bình chữa cháy xách tay là gì?",
     [("Bóp van ngay lập tức", False), ("Rút chốt an toàn", True), ("Lắc bình thật mạnh trong 1 phút", False),
      ("Tháo vòi phun ra khỏi bình", False)]),
    (S, MD, "Khi phun bình chữa cháy, nên hướng loa / vòi phun vào đâu?",
     [("Đỉnh ngọn lửa", False), ("Gốc của đám cháy", True), ("Khói phía trên", False),
      ("Bức tường gần đám cháy", False)]),
    (S, MD, "Khi dùng bình chữa cháy ở ngoài trời có gió, nên đứng ở vị trí nào?",
     [("Cuối hướng gió", False), ("Đầu hướng gió", True), ("Ngay sát đám cháy", False),
      ("Vị trí nào cũng được", False)]),
    (S, MD, "Bình bột chữa cháy loại ABC dùng được cho những đám cháy nào?",
     [("Chỉ chất rắn như gỗ, giấy", False), ("Chất rắn, chất lỏng và chất khí", True),
      ("Chỉ kim loại như natri, magie", False), ("Chỉ thiết bị điện", False)]),
    (S, MD, "Khi sử dụng bình khí CO2, cần tránh điều gì?",
     [("Cầm vào loa phun vì có thể bị bỏng lạnh", True), ("Rút chốt an toàn trước khi phun", False),
      ("Hướng loa phun vào gốc lửa", False), ("Đứng ở đầu hướng gió", False)]),
    (S, MD, "Dầu ăn trong chảo bị bốc cháy, cách xử lý đúng là gì?",
     [("Đổ nước vào chảo", False), ("Tắt bếp và đậy kín nắp chảo hoặc dùng chăn chữa cháy", True),
      ("Bưng chảo chạy ra ngoài", False), ("Quạt mạnh cho tắt lửa", False)]),
    (S, MD, "Phát hiện mùi gas rò rỉ trong bếp, việc KHÔNG được làm là gì?",
     [("Khóa van bình gas", False), ("Mở cửa cho thông thoáng", False),
      ("Bật hoặc tắt công tắc điện, quạt điện", True), ("Báo cho người có chuyên môn kiểm tra", False)]),
    (S, MD, "Trong đám cháy, nguyên nhân gây tử vong nhiều nhất thường là gì?",
     [("Bị bỏng do ngọn lửa", False), ("Ngạt và nhiễm độc khói, khí CO", True),
      ("Bị vật rơi trúng", False), ("Điện giật", False)]),
    (S, MD, "Trước khi mở một cánh cửa khi đang có cháy, nên kiểm tra thế nào?",
     [("Dùng mu bàn tay áp vào tay nắm hoặc cánh cửa xem có nóng không", True),
      ("Đạp mạnh cửa ra ngay", False), ("Nhìn qua lỗ khóa", False), ("Gõ cửa 3 lần", False)]),
    (S, MD, "Đám cháy thiết bị điện đang có điện, việc cần làm trước tiên là gì?",
     [("Dùng nước dập ngay", False), ("Ngắt nguồn điện cung cấp cho thiết bị", True),
      ("Dùng tay rút phích cắm đang cháy", False), ("Phủ chăn ướt lên thiết bị đang có điện", False)]),
    (S, H, "Nước dập tắt đám cháy chủ yếu theo cơ chế nào?",
     [("Làm lạnh vùng cháy xuống dưới nhiệt độ bắt cháy", True), ("Cung cấp thêm oxy", False),
      ("Tạo phản ứng hóa học sinh ra khí cháy", False), ("Làm tăng nhiệt độ chất cháy", False)]),
    (S, H, "Vì sao không dùng nước để dập đám cháy xăng dầu?",
     [("Nước nặng hơn xăng dầu, chìm xuống làm chất cháy nổi lên và lan rộng", True),
      ("Nước làm xăng dầu đông cứng", False), ("Nước sinh ra khí độc khi gặp xăng", False),
      ("Nước không đủ lạnh để dập lửa", False)]),
    (S, H, "Kim đồng hồ áp suất của bình bột chữa cháy chỉ vào vùng màu nào là bình còn đủ áp?",
     [("Màu xanh", True), ("Màu đỏ phía trái", False), ("Màu đỏ phía phải", False), ("Màu vàng", False)]),
    (S, H, "Khi bị mắc kẹt trong phòng có cháy và không thể thoát ra, cách xử lý hợp lý nhất là gì?",
     [("Chèn kín khe cửa bằng khăn ướt, ra gần cửa sổ ra tín hiệu và gọi 114", True),
      ("Nhảy từ tầng cao xuống ngay", False), ("Trốn vào tủ quần áo", False), ("Mở cửa lao ra hành lang đầy khói", False)]),
    (S, H, "Khi báo cháy qua số 114, thông tin quan trọng nhất cần cung cấp là gì?",
     [("Địa chỉ chính xác nơi xảy ra cháy", True), ("Họ tên đầy đủ của người gọi", False),
      ("Giá trị tài sản bị cháy", False), ("Thời tiết hôm đó", False)]),
    (S, H, "Sự cháy có thể lan truyền theo những hình thức nào?",
     [("Dẫn nhiệt, đối lưu, bức xạ nhiệt và tiếp xúc trực tiếp với ngọn lửa", True),
      ("Chỉ qua ngọn lửa trực tiếp", False), ("Chỉ qua khói", False), ("Chỉ qua dây điện", False)]),
    (S, E, "Khi nghe chuông báo cháy trong tòa nhà, nên làm gì?",
     [("Bình tĩnh thoát nạn theo lối thoát nạn đến điểm tập kết", True), ("Tiếp tục làm việc chờ xác nhận", False),
      ("Đi thang máy cho nhanh", False), ("Lên sân thượng chờ", False)]),
    # ---- nhiều đáp án ----
    (M, E, "Những việc nào nên làm khi thoát nạn khỏi đám cháy?",
     [("Đi theo biển chỉ dẫn lối thoát nạn", True), ("Dùng thang bộ", True), ("Dùng thang máy", False),
      ("Quay lại lấy tài sản", False)]),
    (M, E, "Những hành vi nào dễ gây cháy trong văn phòng?",
     [("Cắm quá nhiều thiết bị vào một ổ cắm", True), ("Hút thuốc lá và vứt tàn bừa bãi", True),
      ("Tắt điện khi ra về", False), ("Để giấy tờ sát thiết bị phát nhiệt", True)]),
    (M, E, "Những số điện thoại khẩn cấp nào đúng ở Việt Nam?",
     [("113 - Công an", True), ("114 - Cứu hỏa, cứu nạn cứu hộ", True), ("115 - Cấp cứu y tế", True),
      ("118 - Cứu hỏa", False)]),
    (M, MD, "Những loại đám cháy nào KHÔNG được dùng nước để dập?",
     [("Xăng dầu", True), ("Thiết bị điện đang có điện", True), ("Gỗ, giấy, vải", False),
      ("Kim loại kiềm như natri, kali", True)]),
    (M, MD, "Thao tác đúng khi sử dụng bình bột chữa cháy xách tay gồm những gì?",
     [("Rút chốt an toàn", True), ("Hướng loa phun vào gốc lửa", True), ("Bóp van để phun", True),
      ("Đứng cuối hướng gió", False)]),
    (M, MD, "Khi phát hiện rò rỉ gas, cần làm những việc nào?",
     [("Khóa van bình gas", True), ("Mở cửa để thông gió", True), ("Bật đèn để kiểm tra cho rõ", False),
      ("Không dùng lửa, không bật tắt thiết bị điện", True)]),
    (M, MD, "Những thông tin nào cần cung cấp khi gọi báo cháy 114?",
     [("Địa chỉ nơi xảy ra cháy", True), ("Loại chất đang cháy, quy mô đám cháy", True),
      ("Có người bị mắc kẹt hay không", True), ("Số tài khoản ngân hàng", False)]),
    (M, MD, "Những vị trí nào KHÔNG được để đồ đạc gây cản trở?",
     [("Lối thoát nạn, cầu thang bộ", True), ("Trước tủ, hộp chữa cháy", True), ("Kho chứa đồ", False),
      ("Cửa thoát hiểm", True)]),
    (M, H, "Những biện pháp nào giúp phòng cháy khi sạc xe điện, pin, điện thoại?",
     [("Không sạc qua đêm khi không có người trông", True), ("Dùng bộ sạc đúng loại của nhà sản xuất", True),
      ("Để sạc gần chăn, đệm cho êm", False), ("Ngừng sạc khi pin phồng, nóng bất thường", True)]),
    (M, H, "Bình khí CO2 phù hợp để chữa những đám cháy nào?",
     [("Thiết bị điện, điện tử điện áp thấp", True), ("Chất lỏng dễ cháy trong không gian nhỏ", True),
      ("Kim loại như magie, natri", False), ("Đám cháy lớn ngoài trời gió mạnh", False)]),
    (M, H, "Những biện pháp chữa cháy cơ bản dựa trên tam giác lửa gồm những gì?",
     [("Làm lạnh để hạ nhiệt độ", True), ("Làm ngạt, cách ly oxy", True), ("Cách ly chất cháy khỏi vùng cháy", True),
      ("Bổ sung thêm oxy cho đám cháy", False)]),
    (M, H, "Khi bị mắc kẹt trong phòng có cháy, nên làm những việc nào?",
     [("Chèn khe cửa bằng khăn ướt", True), ("Ra tín hiệu ở cửa sổ", True), ("Gọi 114 báo vị trí của mình", True),
      ("Mở cửa ra hành lang đầy khói", False)]),
    # ---- đúng / sai ----
    (TF, E, "Được phép dùng thang máy để thoát nạn khi có cháy.", False),
    (TF, E, "Khói nóng thường bốc lên cao nên khi thoát nạn cần cúi thấp người.", True),
    (TF, E, "Sau khi thoát ra ngoài an toàn, không được quay lại đám cháy để lấy tài sản.", True),
    (TF, E, "Có thể dùng nước để dập đám cháy dầu ăn trong chảo.", False),
    (TF, MD, "Bình chữa cháy xách tay cần được kiểm tra định kỳ để bảo đảm còn sử dụng được.", True),
    (TF, MD, "Khi có cháy, nên mở toang tất cả cửa sổ để khói thoát nhanh.", False),
    (TF, MD, "Được khóa cửa thoát hiểm trong giờ làm việc để giữ an ninh.", False),
    (TF, MD, "Khi ngửi thấy mùi gas, không được bật hoặc tắt công tắc điện.", True),
    (TF, H, "Bình khí CO2 phù hợp để dập đám cháy kim loại như magie, natri.", False),
    (TF, H, "Phải ngắt nguồn điện trước khi chữa cháy thiết bị điện.", True),
    (TF, H, "Chỉ cần hai yếu tố chất cháy và oxy là sự cháy đã xảy ra.", False),
    (TF, H, "Phun bình chữa cháy vào đỉnh ngọn lửa hiệu quả hơn phun vào gốc lửa.", False),
    (TF, MD, "Cắm nhiều thiết bị công suất lớn vào cùng một ổ cắm có thể gây quá tải và cháy.", True),
]


def main() -> None:
    if settings.is_product:
        raise SystemExit("Dữ liệu TEST - không chạy trên product (APP_ENV=product).")
    db = SessionLocal()
    try:
        category = db.query(QuestionCategory).filter(QuestionCategory.name == CATEGORY).first()
        if category is None:
            category = QuestionCategory(name=CATEGORY)
            db.add(category)
            db.flush()
        existing = {h for (h,) in db.query(Question.content_hash)}
        added = 0
        for qtype, difficulty, content, raw in QUESTIONS:
            options = (
                true_false_options(raw)
                if qtype is TF
                else [QuestionOptionIn(content=text, is_correct=ok) for text, ok in raw]
            )
            if error := check_options(qtype, options):
                raise SystemExit(f"Câu không hợp lệ ({error}): {content}")
            digest = content_hash(content)
            if digest in existing:
                continue
            db.add(
                Question(
                    content=content,
                    content_hash=digest,
                    category_id=category.id,
                    type=qtype,
                    difficulty=difficulty,
                    options=option_rows(options),
                )
            )
            existing.add(digest)
            added += 1
        db.commit()
        print(f"Danh mục “{CATEGORY}”: thêm {added}/{len(QUESTIONS)} câu (câu trùng nội dung bỏ qua).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
