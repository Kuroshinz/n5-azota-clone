# P0 — xác nhận phiên trước khi vào phòng thi, giới hạn PWA cache

- Lỗi mạng, HTTP 503 hay cấu trúc phản hồi không hợp lệ từ API hồ sơ không đồng nghĩa với khách. Phòng thi chờ xác nhận và cho thử lại tại chỗ, không yêu cầu đề / tạo lượt thi trước khi biết danh tính. Phản hồi xác nhận khách (null hoặc 401 tương thích) vẫn vào phòng bình thường.
- Service worker chỉ dùng fallback cache cũ cho static assets Next.js cùng origin; không phục vụ nội dung trang riêng, đề/đáp án, API, RSC từ cache cũ khi mất mạng. Không xóa cache/dữ liệu người dùng. Khi storage không khả dụng, tùy chọn banner cài PWA không được làm sập phòng thi.
- QA localhost: chặn hồ sơ bằng 503 rồi lỗi mạng, xác nhận không mở đề, retry xác thực đúng người, nộp đúng một lần; guest thật; service worker thật với cache giả và offline. Desktop/mobile. Không thay đổi DB/schema/secrets.
- Gate toàn bộ: chờ nhánh QA; chỉ tích hợp nếu cả hai đợt qua.

Gate 51879783024: TypeScript, 480 Vitest thường + 81 PostgreSQL, build đạt; cả desktop/mobile auth retry + PWA cache đạt. Dừng trước hồi quy còn lại vì locator thông báo bản nháp ở đợt trước. Chạy lại gate đầy đủ với locator đã sửa; chưa deploy.

Tiếp tục trên qa/exam-exit-auth-fixtures-20261226: tách namespace fixture mới khỏi admin actor; chưa được tích hợp. Gate cần đạt toàn bộ trước khi cập nhật main. Classroom sync đã chuẩn bị local, hoãn push đến khi core xanh.

Gate cuối 51880774447 (b642920): SUCCESS — 561 Vitest gồm PostgreSQL và 102 lượt browser. Xác thực retry, PWA cache, thoát bài thi và toàn bộ hồi quy đạt. Đủ điều kiện tích hợp an toàn vào main.
