# P0 — Bảo vệ bản nháp không thể khôi phục

Base QA `aa42faa` (proctoring lifecycle, main `d034a7e`). Trước đây `readAttempt()` trả `null` cả khi không có dữ liệu lẫn khi dữ liệu hỏng/quá cũ. Khi trùng key hiện tại, mở lượt mới có thể ghi đè bản nháp cũ. Chỉ mục bản nháp cũng có thể thiếu nếu lần lưu bị lỗi giữa chừng.

- Phân biệt chưa có draft / khôi phục được / có draft cần bảo vệ. Không cấp lượt mới, không ghi đè khi raw tồn tại nhưng lỗi hoặc cũ; bảo vệ cả chuỗi rỗng và bản nháp ở fingerprint đề cũ. Chỉ đọc con trỏ có định dạng key draft. Trả lời có ID không chuẩn và attempt ID/token sai định dạng không được coi là draft hợp lệ.
- Tải JSON câu trả lời nếu đọc an toàn được, không đưa token vào file bình thường. Nếu dữ liệu không đọc được, giữ nguyên văn bản nguồn trong tệp TXT (cảnh báo có thể chứa thông tin lượt thi, không chia sẻ công khai). Nếu chỉ mục thiếu, dùng key đề hiện tại đã xác minh khi có thể; với đề khóa/đóng chưa tải được câu hỏi, cần chỉ mục cũ để tìm. Đề mới mở bằng thẻ riêng `noopener`, không hủy dữ liệu thẻ cũ.
- Khi đọc storage lỗi, không tiếp tục ghi vào key chưa xác minh; thí sinh vẫn có thể làm bài với cảnh báo và nút tải nháp hiện tại. Không đồng bộ đa thiết bị. Bản nháp cũ không tự xóa/khôi phục thành điểm; bản nháp raw không phải bài nộp chính thức.
- Hồi quy bổ sung cho batch giám sát: lưu trạng thái chờ nộp ngay khi tự thu bài được kích hoạt, giữ pending qua pagehide; modal không khẳng định thành công trước phản hồi. Sửa locator của script browser giám sát theo nút thật.

## Gate
- 4 test mới về draft protection (RED trước triển khai API helper, GREEN); 4 test đọc draft cũ pass. Kiểm tra fingerprint cũ, dữ liệu rỗng/hỏng/quá hạn, chỉ mục lỗi/thiếu, xuất raw và không rò token trên JSON thường. TypeScript pass, toàn bộ Vitest 269 pass/13 opt-in PostgreSQL skipped, production build pass; localhost production HTTP smoke shell đề và login 200 (không thay thế browser gate).
- Script `scripts/qa-draft-protection.cjs`: localhost UI + fake API, desktop 1280×800/mobile 390×844; test không tạo lượt khi nháp hỏng/quá cũ, giữ raw nguyên văn kể cả mất index, tải JSON/TXT, khôi phục đúng lượt/đáp án hợp lệ. Gate browser đã thử lại nhưng không khởi động được Chromium; browser và PostgreSQL còn blocker như `docs/qa/2026-12-20-proctoring-lifecycle.md`; không merge main hoặc deploy production.
