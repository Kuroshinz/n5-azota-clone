# P0 — khôi phục phiên trang chủ, cài đặt, quản trị

- Khi API hồ sơ lỗi 503 hoặc mất mạng lúc mở trang, không hạ cấp thành khách, không tải dữ liệu danh mục, không chuyển nhầm sang đăng nhập/trang chủ và không hiển thị trạng thái đã đăng xuất. Retry tại đúng trang rồi dùng actor xác nhận.
- Tài khoản đã xác nhận là khách vẫn vào danh mục công khai và được đưa đến login nếu mở cài đặt; quản trị chỉ mở khi đúng quyền. Không thay đổi API, DB, bí mật hoặc cấu hình production.
- Fixture desktop/mobile: lỗi 503 và network abort trước khi vào ba màn hình; không gọi API dữ liệu, không redirect, retry thấy dữ liệu của tài khoản giả; guest xác nhận vẫn hoạt động đúng. Chờ gate đầy đủ.
