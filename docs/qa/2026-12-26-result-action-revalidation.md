# P0 — xác thực lại kết quả, luyện câu sai và xuất bảng xếp hạng

- Trước khi mở/in chứng nhận, in kết quả, luyện câu sai: xác nhận lại người xem cùng snapshot bài nộp và quyền công bố. Nếu thay đổi nội dung/quyền, hiển thị snapshot mới và không chạy thao tác cũ; nếu sai tài khoản/lỗi máy chủ, ẩn nội dung cũ và cho retry.
- Xuất CSV chỉ dùng các hàng mới được server xác nhận, không xuất bảng điểm cũ nếu giáo viên đã ẩn hoặc phiên đã đổi. Bảo toàn chống spreadsheet injection và không ghi lại điểm.
- Browser desktop/mobile: thay policy sau khi mở kết quả và leaderboard, ngăn practice/CSV; thêm hàng giả rồi CSV có hàng mới; đổi cookie khi chứng nhận đang mở, không in/CSV, retry đúng tài khoản; bản ghi điểm gốc không đổi.
- Không đổi schema/config/secrets. Chỉ bảo vệ thao tác do ứng dụng cung cấp, không thu hồi nội dung đã được xem hoặc phím tắt/máy in trình duyệt. Chờ gate đầy đủ.

Gate 51898386757 (e56d6b4): SUCCESS — TypeScript, 480 + 81 Vitest, production build, 106 lượt Chromium localhost desktop/mobile; policy thay đổi và đổi actor chặn thao tác cũ, CSV mới, retry hoạt động và điểm gốc không đổi. Runtime source/scripts/tests/public giống QA đã kiểm thử.
