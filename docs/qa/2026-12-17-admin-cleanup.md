# P0 — Bảo toàn bài nộp thật khi bảo trì

Base: `6263028` (đã fast-forward từ nhánh QA xóa đề; Vercel success). PR #1 còn draft, không chạm phần import.
- API cũ `cleanup_test` xóa theo điểm 0 hoặc tên chứa test, kể cả bài thật. Không có cờ thử nghiệm đáng tin cậy trong schema; chế độ giáo viên làm thử hiện không lưu kết quả.
- Chặn API cũ (409), kể cả client cache; tiếp tục kiểm tra OWNER trước khi xử lý. Không thực hiện ghi/xóa DB ở nhánh này.
- Thay nút hủy dữ liệu hàng loạt bằng “Kiểm tra bài nộp” mở danh sách, cảnh báo bài điểm 0 là dữ liệu thật. Xóa từng bài có xác nhận vẫn giữ nguyên theo quyền hiện tại.
- Không thay đổi schema, cấu hình hay dữ liệu production.

## Nghiệm thu
- Red/green: 2 regression tests ban đầu thất bại (API trả 200 thay vì 409); sau sửa 4/4 pass (có/không DB, quyền ADMIN/USER).
- TypeScript, full Vitest 43 files / 205 tests pass, 2 opt-in PostgreSQL tests chạy riêng pass (207 tổng), production build pass.
- Next start + PostgreSQL 17.5 disposable 127.0.0.1: Playwright Chromium desktop 1280×800 và mobile 390×844. Tạo bài thật 0 điểm và bài thật tên chứa Test, API cleanup 409, cả hai điểm/ID nguyên vẹn, Owner mở danh sách từ nút mới. Hồi quy xóa đề và quyền công bố điểm cùng hai viewport pass.
- Scripts: qa-admin-cleanup.cjs, qa-exam-deletion.cjs, qa-result-publication.cjs. DB local trắng tạo bằng schema hiện có, token JWT giả chỉ cho tiến trình local; không cài dependency mới vào repo.
- Lần chạy UI đầu tiên timeout do selector chọn hàng desktop ẩn tại mobile; đã sửa selector chỉ lấy phần tử visible và chạy lại cả 3 script trên DB trắng, đều đạt.

## Kế tiếp
1. P0: sửa câu hỏi và nộp bài dùng khóa transaction chung; ràng buộc bản đề đang làm với phiên bản server (HMAC từ dữ liệu câu hỏi, không lộ đáp án); bảo toàn bản nháp nếu đề đổi. Kiểm thử cả hai thứ tự cuộc đua và thử gửi lại cùng attemptId.
2. P0: audit restore JSON Owner — hiện có thể ghi đè câu hỏi và báo khôi phục bài nộp dù chỉ lưu bộ nhớ. Thiết kế fail-closed/khôi phục riêng, có kiểm tra định dạng, tránh sửa/xóa bản ghi đã có; chưa đánh dấu khôi phục an toàn.
3. P0: enforce lịch mở/đóng phía server; thiết kế mô hình lớp/giao đề khả thi bằng dữ liệu giả lập, migration production chỉ khi được phép.
