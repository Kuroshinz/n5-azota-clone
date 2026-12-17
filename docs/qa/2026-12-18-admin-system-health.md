# P0 — Trạng thái quản trị trung thực

Base main `9f84e15` (Vercel success). Không thay schema/config/bí mật DB; chỉ kiểm thử PostgreSQL localhost.

- GET admin/system đọc 6 truy vấn trong cùng repeatable-read transaction; nếu một truy vấn lỗi, trả 503 không kèm số liệu demo hay chi tiết lỗi DB. Production không cấu hình DB cũng 503; môi trường phát triển demo phải có `databaseStatus:local-demo` rõ ràng. Kết quả thành công là xác nhận đã đọc snapshot, không bảo đảm mọi chức năng hệ thống đang ổn.
- UI hiển thị đang kiểm tra / có snapshot PostgreSQL / demo / chưa xác nhận; xóa trạng thái cũ ngay khi tải mới, không biến lỗi thành 0 hoặc khỏe. Chặn response cũ ghi đè khi nhiều lần làm mới. Ghi mốc kiểm tra. Gọi GET để kiểm tra lại, không làm mới cache giả.
- POST clear_cache cũ trả 409 vì không có chức năng xóa cache toàn hệ thống. Đổi mô tả bảo mật không tuyên bố chặn DevTools hoặc bảo đảm 100%; hoạt động gần đây được gọi đúng tên (không phải audit log bền vững hoặc realtime).
- Giới hạn: đây chỉ là snapshot lúc tải, không có giám sát uptime toàn bộ, không phải audit log, chưa xây dựng thao tác cache hay restore thực tế. Không thay đổi phân quyền Admin/Owner.

## Nghiệm thu
- 3 test red trước sửa, 8/8 test bộ health/export pass; TypeScript, 221 Vitest pass + 6 opt-in PostgreSQL riêng (227 tổng) và production build.

- Localhost production build, PostgreSQL disposable, Chromium 1280×800 và 390×844: xác minh GET thật, clear_cache cũ 409, mô phỏng GET 503 ở browser, xóa trạng thái cũ/hoạt động, không tràn ngang, làm mới phục hồi. Hồi quy xuất Owner, cleanup, xóa đề, công bố kết quả pass cả hai kích thước (10/10 lượt).

## Tiếp theo
- P0: optimistic concurrency phía trình soạn đề từ hai phiên, lưu lượt thi và thiết kế giao đề/lớp trên DB QA, không thay DB production khi chưa được phép.
- P1: teacher/mobile; xác minh PR import #1 riêng.
