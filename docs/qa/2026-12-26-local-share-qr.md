# P1 — QR nội bộ, không gửi đường dẫn đề ra ngoài

- Gate nhánh 1469bb3: 51905926979 SUCCESS (481 + 81 Vitest, 114 browser) đã khắc phục clipboard và yêu cầu xác nhận QR bên ngoài. Đồng bộ main 0b32152 (retry phiên) trước khi tích hợp; thay QR bên ngoài bằng encoder chạy ngay trên trình duyệt.
- Dùng bản upstream MIT qrcode-generator js2.0.4, commit 83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8, giữ nguyên source và LICENSE đã đối chiếu git blob; không thêm dependency production.
- QR SVG có vùng trắng 4 module, sửa lỗi M; URL chuẩn chính xác, fallback mã/link khi dữ liệu không hợp lệ. Không gọi bên thứ ba.
- QA browser dùng decoder jsQR độc lập, tải hình QR đã render vào canvas, xác minh URL giải mã đúng và không có request ngoại mạng; kiểm tra copy thành công và bị từ chối, 1280/390. Gate đầy đủ trước main.

Gate 51910582095 (43ecc68): SUCCESS — TypeScript, 483 + 81 Vitest, production build, 116 desktop/mobile Chromium localhost flows. Independent decoder verified exact share URL at both viewports; zero external requests and honest clipboard fallback. Runtime source/scripts/tests/public match the gated QA tree.
