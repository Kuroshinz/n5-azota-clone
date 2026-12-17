# P0 — Trung thực khi xuất dữ liệu và bảo vệ khôi phục

Base `2ef58ed` (main, Vercel success). Không chạm PR import #1.
- Tạm khóa API restore cũ trả 409, không ghi dữ liệu. Luồng cũ không phải restore thực: có thể ghi đè đề, không phục hồi thông tin đăng nhập/PIN, chỉ lưu bài nộp trong memory rồi báo thành công. Đổi UI chủ sở hữu thành thông báo rõ, không còn nút tải lên/khôi phục thiếu an toàn.
- Giữ xuất JSON dành riêng Owner, ghi rõ `restorable:false`, `source:postgresql` hoặc `local-demo`, tên file Data_Export. Cảnh báo dữ liệu cá nhân/đáp án và không chứa bí mật đăng nhập.
- Toàn bộ export PostgreSQL đọc bằng one repeatable-read transaction; lỗi nguồn trả 503 thay vì thành công giả từ bộ nhớ, không tạo file thiếu. Production thiếu DB cũng trả 503. Không trả nội dung lỗi driver. Không lộ passwordHash hoặc PIN digest. Quyền ADMIN thường vẫn 403.
- Client cũ POST không body vẫn xuất được. Action không hợp lệ bị từ chối; restore vẫn tắt kể cả client cũ.
- Giới hạn: đây là file đối chiếu dữ liệu, không phải backup phục hồi hệ thống. Chưa thiết kế restore kiểm chứng trên DB tách biệt, và GET thông tin hệ thống hiện vẫn fallback demo khi lỗi DB. Không thay đổi schema, bí mật, cấu hình hay dữ liệu production.

## Nghiệm thu
- 4 test red trước sửa; 5/5 test mới pass sau sửa, cùng test quyền Owner. TypeScript pass, 45 file / 213 unit tests pass + 5 opt-in PostgreSQL tests pass riêng, tổng 218.
- Production build pass. PostgreSQL 17.5 local disposable + Chromium next start 1280×800, 390×844: tạo tài khoản giả, đề có PIN và bài 0 điểm; gọi restore cũ 409, đề gốc không đổi và đề lạ không xuất hiện; tải file từ UI Owner, kiểm tra nguồn, bài nộp 0 điểm được giữ, không passwordHash/PIN digest, không tràn ngang. Cả hai viewport pass.
- Hồi quy toàn bộ các script phiên bản đề, cleanup bài nộp, xoá đề và công bố kết quả trên cả hai viewport đều pass. Không ghi/xóa dữ liệu production.
- Scripts: qa-admin-export.cjs và các script QA trước.

## Kế tiếp
1. P0: deadline server, token lượt làm và khôi phục bản nháp khi mất mạng; chặn vào trước giờ/đề đã hết hạn, cho phép xác nhận lại lượt đã nộp.
2. P0: xử lý trạng thái GET thông tin hệ thống không xác nhận DB, và thiết kế luồng phục hồi kiểm chứng riêng với backup thực.
3. P0: optimistic revision cho trình soạn giáo viên, thiết kế lớp và giao đề với dữ liệu giả lập, không migration production nếu chưa được phép.
