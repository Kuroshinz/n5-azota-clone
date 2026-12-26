# P0/P1 — xác minh phiên giáo viên và số bài nộp

- Danh sách/tạo/sửa đề và bảng điểm phân biệt phiên không xác nhận được (503/mất mạng) với chưa đăng nhập. Retry tại chỗ thay vì báo sai quyền hoặc yêu cầu đăng nhập lại. Giữ luồng xác nhận actor/phiên bản như trước.
- Không đọc số bài nộp từ localStorage cũ khi server không trả số hợp lệ; hiển thị chưa xác nhận, vô hiệu hóa nút xóa tới khi server xác nhận 0. Server vẫn là lớp bảo vệ cuối. Không xóa cache/dữ liệu người dùng.
- QA desktop/mobile: hồ sơ 503 trên bốn màn hình rồi retry; server giả lập thiếu submissionCount và browser có cache điểm cũ, không hiển thị số sai/không xóa, khi tải lại số 0 thì nút xóa hợp lệ; không thực hiện xóa hoặc ghi grade.
- Stack trên secondary session retry. Chờ gate toàn bộ, không thay đổi schema/config/secrets production.

Gate 51898947895 (7abd484): SUCCESS — TypeScript, 480 + 81 Vitest, production build, 110 lượt Chromium localhost desktop/mobile; cả 4 trang teacher retry đúng actor, số bài nộp chưa xác nhận không dùng cache và khóa xóa, tải lại xác nhận 0 thì mở nút, không ghi/xóa. Runtime source/scripts/tests/public giống QA đã kiểm thử.
