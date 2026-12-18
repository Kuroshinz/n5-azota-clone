# P0 — Kiểm tra dữ liệu nộp bài
- Từ main `83a1a7b`, không schema/migration/bí mật. ID lượt thi do client cung cấp phải là UUID; không tạo lượt mới nếu ID hỏng. API phân biệt payload lỗi (400, no-store), giới hạn cấu trúc câu trả lời và thông tin khách; số điện thoại tài khoản lấy từ phiên đã xác thực. UI giữ bản nháp, cho tải JSON và hiển thị lỗi, không báo nộp thành công.
- Giữ tương thích client cũ không gửi ID/answers; chưa giới hạn kích thước toàn bộ HTTP body hoặc proctoringReport trong đợt này. Các giới hạn 5000 câu/16384 ký tự/512 ký tự được chọn bảo thủ để kiểm tra cấu trúc.
- RED/GREEN unit payload và TypeScript đã qua. Gate toàn bộ Vitest, production build, PostgreSQL và Chromium localhost desktop/mobile đang chạy. Chỉ QA, chưa triển khai khi chưa đủ gate.
