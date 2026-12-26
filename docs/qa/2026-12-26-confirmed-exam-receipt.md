# P0 — hiển thị xác nhận nộp bài khi trang kết quả chậm/mất kết nối

- Sau phản hồi nộp thành công hoặc kiểm tra lại bài đã nộp thành công, dừng giao diện làm bài ngay, không để timer/nút nộp dễ gây nhầm rằng máy chủ chưa nhận. Màn hình xác nhận không hiện điểm/đáp án; vẫn tự mở trang kết quả như trước và có liên kết truy cập trực tiếp nếu điều hướng chậm.
- Giữ nguyên quy tắc xác nhận chính thức, idempotency và bảo vệ bản nháp xung đột/khôi phục; chỉ xóa nháp theo điều kiện cũ. Không lưu thêm nội dung, mã dự thi, hoặc bí mật; màn hình dự phòng chỉ tồn tại trong phiên đang mở, không bảo đảm khôi phục guest sau khi đóng thẻ.
- QA: trì hoãn route kết quả sau commit chính thức và sau khôi phục mất phản hồi; desktop/mobile, kiểm tra fallback, đúng một bản ghi và kết quả ẩn, nháp khôi phục giữ nguyên. Gate toàn bộ trước tích hợp. Không đổi schema/DB production.

Gate 51886192782 (ec35c05): SUCCESS — TypeScript, 480 + 81 Vitest, production build, 104 lượt browser desktop/mobile. Xác nhận và khôi phục khi route bị trì hoãn, fallback link, một bài chính thức, kết quả ẩn và bản nháp khôi phục đạt; runtime giống source/tests/scripts/public đã kiểm thử.
