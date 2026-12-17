# P0 — Khóa nhất quán giữa đề và bài nộp

Base `9ee056c`. Đọc main, nhánh QA và PR #1 (vẫn draft); không sửa phần import đang có PR.
- Phiên bản HMAC có cả câu hỏi, đáp án và điểm, không lộ khóa đáp án. Đề hiển thị qua GET cấp token cùng nội dung, không cache; PIN chưa xác thực không cấp token. Đổi tên/chính sách công bố điểm không đổi phiên bản.
- Mọi đường lưu đề qua examService (kể cả restore) và chấm điểm DB dùng transaction ReadCommitted với row lock FOR UPDATE của cùng đề; chặn sửa câu đã có bài nộp sau khi lấy khóa, kể cả race. Khi đề đã đổi sau lúc đọc bản cũ, trả 409 thay vì chấm nhầm. Không upsert đè một đề mới nếu ID đụng nhau.
- Xác nhận nộp lại cùng attemptId trả bài cũ, kể cả nộp đồng thời; không tạo hai điểm. Đọc lại chính sách công bố khi trả kết quả.
- Client gửi phiên bản lúc mở đề, lưu chung bản nháp; 409 giữ câu trả lời, có nút tải JSON chứa câu trả lời, ID đề/lượt/phiên bản. Reload bản nháp có cùng nội dung hiển thị nhưng khác đáp án không gán vào bản mới.
- Giới hạn tương thích: các tab/client cũ chưa gửi token được phép dùng phiên bản lúc server nhận request (khóa DB ngăn race trong request, nhưng không thể xác nhận bản đã xem trước đó). Bản nháp cũ không có phiên bản vẫn mở được. Khi nội dung câu hỏi hiển thị đổi, khóa lưu nháp khác: bản nháp cũ không bị xóa nhưng chưa có màn hình tìm lại tất cả bản nháp. Chưa lưu bản đề lịch sử đầy đủ, chưa khóa chống sửa đè từ tab giáo viên mở trước (nếu chưa có bài nộp), chưa bảo đảm thời gian thi server. Không thay đổi schema/cấu hình/bí mật DB.

## Nghiệm thu
- Red/green: 3 test API/service ban đầu fail; nay pass: HMAC đổi khi đáp án đổi, từ chối phiên bản cũ, giữ kết quả/idempotency, chặn save trực tiếp sau có bài.
- TypeScript pass; full Vitest 44 file, 208 pass, 5 opt-in skipped. Riêng PostgreSQL 17.5 local disposable: 5/5 (3 phiên bản + 2 xóa đề), tổng 213.
- Production build pass. Next start + PostgreSQL local 127.0.0.1: Chromium 1280×800 và 390×844, tạo đề, học sinh mở/chọn A, giáo viên đổi đáp án B, nộp bị 409, tải bản nháp đúng ID phiên bản và đáp án A, reload vẫn báo xung đột, người làm bản mới chọn B đạt 10, xác nhận sửa câu sau nộp bị chặn nhưng đổi tên được. Không tràn màn hình.
- Hồi quy script dọn bài, xóa đề, công bố kết quả trên cả hai viewport: pass. Dữ liệu/tài khoản giả, JWT riêng theo tiến trình. Không truy cập DB production.
- Scripts: qa-exam-version.cjs, qa-admin-cleanup.cjs, qa-exam-deletion.cjs, qa-result-publication.cjs.

## Kế tiếp
1. P0 restore/sao lưu: audit tính đúng đắn của bản backup, không rơi sang dữ liệu demo hoặc ghi đè dữ liệu thật, không báo khôi phục thành công nếu chưa ghi được. Giữ tải bản xuất dữ liệu; xây luồng restore kiểm chứng riêng.
2. P0 thời điểm mở/đóng và token lượt làm có deadline máy chủ; xử lý trường hợp mất mạng và nộp lại trước thời hạn.
3. P0 kiểm soát bản phiên bản ngay trên trình soạn giáo viên và thiết kế lớp/giao đề bằng dữ liệu giả lập; migration production cần được phép.
