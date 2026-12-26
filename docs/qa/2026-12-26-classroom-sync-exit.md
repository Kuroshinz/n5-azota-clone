# Đồng bộ classroom QA — chưa triển khai production

Giữ nhánh classroom QA bcd0ea2 (schema vẫn chưa được cấp phép production); đồng bộ hai đợt P0 về thoát phiên thi, đăng xuất sai tài khoản, xác thực retry và giới hạn cache PWA. Không thay đổi classroom schema/config hay secrets. Gate core b642920 PASS (561 Vitest, 102 browser); runtime main 40bc296. Chạy lại classroom + core localhost riêng, không kích hoạt production.
