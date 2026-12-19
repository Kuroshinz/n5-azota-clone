# P1 bảo mật — CSV admin
- Main `f561df4`. Các export CSV admin trước đây ghép chuỗi trực tiếp, tên đề/tên học sinh bắt đầu bằng ký tự công thức có thể trở thành công thức spreadsheet khi mở file. Dùng chung encoder giáo viên (BOM UTF-8, escape quote/newline, prefix apostrophe ký tự = + - @ hoặc control), bảo toàn số điện thoại 0 đầu, điểm số giữ kiểu số, thời gian giờ VN, không đổi dữ liệu DB. Áp dụng đề thi, bảng điểm và hàm xuất người dùng hiện có.
- Cách bảo vệ tương thích CSV phổ biến; không thể đảm bảo mọi chương trình bảng tính hoặc thao tác lưu lại file của người dùng. Không thêm tính năng xuất người dùng mới.
- RED/GREEN unit 2 tests + 4 regression teacher CSV, TypeScript pass; full Vitest, build, PostgreSQL, Chromium localhost desktop/mobile đang chạy. Chỉ QA nếu thiếu gate.
