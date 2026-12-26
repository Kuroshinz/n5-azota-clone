# P1 — sao chép lời mời trung thực và QR theo nhu cầu

- Chỉ báo đã sao chép khi clipboard trả thành công; nếu bị chặn, cho chép tay mã đề hoặc đường link, không báo thành công giả.
- Không tự gửi link tới dịch vụ QR bên ngoài khi mở modal. Giữ khả năng tạo QR qua nút rõ ràng, mô tả dữ liệu gửi; nếu lỗi thì vẫn chia sẻ bằng link/mã đề. Quyết định tạm thời vì npm registry local không trả kết quả để dùng encoder nội bộ; ưu tiên QR nội bộ ở đợt tiếp theo.
- Fixture localhost desktop/mobile mock clipboard từ chối, QR intercept không phát ra mạng, xác minh không gọi trước khi bấm. Không thay đổi DB, secret hay cấu hình production. Chờ TypeScript, toàn bộ Vitest/build/Chromium.
