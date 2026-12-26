# P0 — bảo vệ đăng xuất khác tài khoản và bản nháp chưa bền vững

Base: f4a44f7. Không thay đổi DB/schema, bí mật hoặc dữ liệu sản xuất.

- Thẻ cũ gửi ID tài khoản đang hiển thị khi đăng xuất. Cookie tài khoản khác trả 409, không gửi Set-Cookie; lỗi xác thực DB trả 503; cookie hết hạn/vắng mặt vẫn có thể xóa. API cũ không có header giữ tương thích.
- Phòng thi chính thức cảnh báo khi rời trang, tải lại hoặc đóng thẻ nếu lưu nháp lỗi, xung đột nháp, hoặc chưa nhận kết quả gửi bài. Từ chối rời phòng nếu người dùng hủy xác nhận. Không chặn khôi phục thông thường khi nháp lưu được; trình duyệt có thể không hiển thị beforeunload trên một số nền tảng mobile.
- QA mới: hai tài khoản giả, đổi cookie giữa hai thẻ, xác minh 409 không xóa cookie; ép lỗi ghi sessionStorage, kiểm tra trước khi rời trang, xuất đáp án đang làm, nộp một lần và đăng xuất đúng tài khoản. Hồi quy xung đột nháp xác nhận reload chủ động.
- Gate: TypeScript, Vitest toàn bộ, build production và regression desktop/mobile localhost trên PostgreSQL giả lập; chờ CI trước khi tích hợp.

Gate 51879461966: TypeScript/Vitest/build và PostgreSQL opt-in đạt; browser dừng ở locator thông báo lưu nháp (vùng status có thêm nút xuất). Chuyển sang locator theo role + nội dung; chạy lại đầy đủ. Không tích hợp khi browser chưa đạt.

Gate 51880111720: 480 + 81 Vitest, build, cả hai kích thước browser ca mới đạt. Hồi quy admin actor dừng do số điện thoại giả của ca mới trùng fixture cũ (09811 + viewport tag); 409 đúng, nhưng bản ghi giả đã có từ test trước. Dành prefix 09731–09734 chưa được dùng cho cả hai ca mới. Chạy lại tất cả trên bản sạch.

Gate cuối 51880774447 (b642920): SUCCESS — TypeScript, 480 + 81 Vitest, production build, 102 lượt Chromium desktop/mobile. Cả logout stale, bảo vệ bản nháp, xuất và nộp một lần đạt. Bản runtime giữ chính xác nội dung src/scripts/tests/public đã kiểm thử.
