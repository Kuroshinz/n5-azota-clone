# Đồng bộ classroom QA — chưa triển khai production

Giữ nhánh classroom QA bcd0ea2 (schema vẫn chưa được cấp phép production); đồng bộ hai đợt P0 về thoát phiên thi, đăng xuất sai tài khoản, xác thực retry và giới hạn cache PWA. Không thay đổi classroom schema/config hay secrets. Gate core b642920 PASS (561 Vitest, 102 browser); runtime main 40bc296. Chạy lại classroom + core localhost riêng, không kích hoạt production.

Gate c990db6: classroom 51885903294 PASS (498 regular, 36 classroom opt-in, 4 browser); core 51885903288 PASS (498 regular + 81 PostgreSQL, 102 browser). Tiếp tục đồng bộ main 475e6f1 (xác nhận nộp bài, in/Word kiểm tra lại quyền); không kích hoạt schema lớp trên production.
