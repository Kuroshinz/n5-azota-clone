# P0 — xác thực lại trước khi in / tải Word

- Nút in và tải Word phải đọc lại đề từ máy chủ với ID tài khoản ban đầu, không dùng riêng quyền đã tải lúc mở màn hình. Nếu tài khoản đổi, quyền in hết, kết nối lỗi, phiên bản câu hỏi hay tiêu đề/thời lượng/số câu thay đổi: không xuất, ẩn bản in cũ và cho thử lại.
- Không thay đổi quyền API, DB hay lưu trữ. Chỉ bảo vệ thao tác do ứng dụng cung cấp; nội dung đã hiển thị không thể thu hồi và máy in/phím tắt của trình duyệt nằm ngoài quyền kiểm soát ứng dụng.
- Mở rộng QA print thực: đổi cookie khi đang mở khóa đáp án, không phát sinh tải Word; đổi tiêu đề cùng tài khoản, không in bản cũ; tải lại và in đúng; hồi quy manual refresh, guest, file Word, mobile. Stack trên ca xác nhận nộp bài; chờ toàn bộ gate.

Gate 51886642809 (e7ea8a5): SUCCESS — TypeScript, 480 + 81 Vitest, production build, 104 lượt Chromium desktop/mobile; stale download blocked, stale revision print blocked, fresh print and retry work. Runtime source/scripts/tests/public identical to tested QA.
