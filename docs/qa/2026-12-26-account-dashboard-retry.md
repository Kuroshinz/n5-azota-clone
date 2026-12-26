# P0 — khôi phục phiên trang chủ, cài đặt, quản trị

- Khi API hồ sơ lỗi 503 hoặc mất mạng lúc mở trang, không hạ cấp thành khách, không tải dữ liệu danh mục, không chuyển nhầm sang đăng nhập/trang chủ và không hiển thị trạng thái đã đăng xuất. Retry tại đúng trang rồi dùng actor xác nhận.
- Giữ nguyên middleware: không cookie chuyển đến login; cookie hết hạn được API xác nhận là khách vẫn dùng danh mục công khai và được đưa đến login nếu mở cài đặt; quản trị chỉ mở khi đúng quyền. Không thay đổi API, DB, bí mật hoặc cấu hình production.
- Fixture desktop/mobile: lỗi 503 và network abort trước khi vào ba màn hình; không gọi API dữ liệu, không redirect, retry thấy dữ liệu của tài khoản giả; guest xác nhận vẫn hoạt động đúng. Chờ gate đầy đủ.

Gate 51904672060: dừng test guest vì middleware chuyển đến /login khi không có cookie (hành vi hiện hữu). Chỉnh fixture để kiểm tra cả redirect thật và nhánh catalog khi API xác nhận null với cookie không hợp lệ; không đổi source. Chạy gate đầy đủ lại.

Gate 51905324561: guest catalog trả 409 do header actor rỗng không hợp lệ ở API public. Khôi phục header chỉ cho actor đã xác nhận (public=true vốn luôn trả danh mục công khai, không dùng cookie). Giữ chặn khi phiên chưa xác nhận; chạy lại toàn bộ gate trước main.

Gate 51906126992 (f220aa7): SUCCESS — TypeScript, 481 + 81 Vitest, production build, 114 lượt Chromium localhost desktop/mobile; retry cả ba trang đúng actor, guest giữ hành vi cũ, không ghi dữ liệu. Runtime source/scripts/tests/public giống QA đã chạy.
