# P0 — Bảo toàn bài nộp khi xóa đề

Base: add080e, đã xác nhận Vercel success cho đợt công bố điểm. Không chạm PR import #1.

## Thay đổi
- Chặn xóa đề đã có bài nộp ở giáo viên, Admin (xóa một và hàng loạt). Trả 409, hướng dẫn chuyển đề sang riêng tư thay vì xóa dữ liệu. Bulk có đề được bảo vệ thì không xóa bất cứ đề nào.
- PostgreSQL transaction ReadCommitted khóa hàng đề với FOR UPDATE trước khi đếm submission. Nếu một bài nộp đang ghi, khóa FK khiến thao tác xóa chờ đến khi commit rồi kiểm tra lại; bài nộp không bị cascade xóa sau khi server đã xác nhận.
- Không xóa cache trước khi DB xác nhận, không báo thành công khi DB lỗi; DB xác nhận không tìm thấy thì không hồi sinh đề cũ từ cache.
- Nút xóa đề đã có bài nộp bị vô hiệu hóa trên danh sách giáo viên, cảnh báo xác nhận rõ điều kiện. Admin nhận lỗi máy chủ thay vì xóa bài nộp hàng loạt.
- Không sửa schema hay cấu hình DB production; mọi dữ liệu QA phát sinh trong PostgreSQL 17.5 tạm chỉ trên 127.0.0.1 hoặc bộ nhớ giả lập.

## Nghiệm thu
- TypeScript đạt; 42 file unit test, 201 test đạt, 2 test PostgreSQL opt-in được skip trong suite thường và chạy riêng đều đạt (tổng 203).
- Production build đạt.
- PostgreSQL 17.5 thật, local disposable DB: test all-or-nothing khi bulk chứa đề có bài nộp, test concurrent FK insert commit -> khóa xóa chờ và trả bị chặn. 2/2 đạt.
- Chromium next start (production build) với PostgreSQL local riêng: 1280×800 + 390×844, tạo đề có/không bài nộp, từ chối API giáo viên/admin single và bulk, giữ bài điểm 10, xóa đề rỗng từ UI, không tràn ngang danh sách. Hồi quy toàn bộ luồng công bố điểm đợt trước cũng đạt cả desktop/mobile. Scripts: scripts/qa-exam-deletion.cjs, scripts/qa-result-publication.cjs.
- Không kết nối DB production, không ghi/xóa dữ liệu thực. Dùng schema hiện tại để tạo cơ sở dữ liệu cục bộ trắng, JWT tạm riêng.

## Việc kế tiếp
- Race sửa câu hỏi/nộp bài: cùng ràng buộc transaction và phiên bản đề trước khi chấm; tránh chấm nhầm bản đề.
- Xem lại cleanup test submissions ở admin, hiện dùng điểm 0 làm tiêu chí (rủi ro xóa bài thật).
- Lịch bắt đầu/kết thúc và quy tắc nộp muộn phía server, thiết kế giao đề/lớp không migration production.
