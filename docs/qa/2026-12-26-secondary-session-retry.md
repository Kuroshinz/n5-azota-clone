# P0 — không hạ cấp phiên chưa xác nhận thành khách ở trang phụ

- Dùng chung màn hình retry xác thực cho kết quả, bảng xếp hạng, in đề và phòng thi. Khi API phiên trả lỗi mạng/503 (chưa xác nhận được người dùng), không gọi API nội dung dưới danh tính khách. Retry tại chỗ dùng đúng tài khoản được xác nhận, không tạo lượt thi mới. Phiên khách đã được xác nhận vẫn giữ hành vi cũ.
- QA thực tế: với đề riêng tư và dữ liệu giả, trả lỗi mạng hoặc 503 cho hồ sơ trên cả ba màn hình, xác minh không gọi detail trước retry, sau retry header đúng actor và nội dung hiển thị; desktop/mobile. Không đổi API hay schema DB, bí mật, dữ liệu production.
- Stack trên nhánh result-action-revalidation; gate toàn bộ trước khi tích hợp.

Gate 51898645442 (d0ae5b7): SUCCESS — TypeScript, 480 + 81 Vitest, production build, 108 lượt Chromium localhost desktop/mobile; 503/lỗi mạng không gọi nội dung trước retry, phục hồi đúng actor, không thay đổi điểm. Runtime source/scripts/tests/public giống QA đã kiểm thử.
