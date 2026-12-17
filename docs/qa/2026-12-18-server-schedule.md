# P0 — Thời hạn máy chủ và bảo toàn bản nháp

Base main `d442ec3`; PR import #1 vẫn độc lập. Không sửa schema Prisma, cấu hình/bí mật hoặc dữ liệu production.

- GET đề chỉ trả thông tin sảnh, không trả câu hỏi hay phiên bản cho thí sinh trước giờ mở/sau hạn nộp. Giáo viên/quản trị vẫn xem và làm thử; nộp chính thức phải tuân theo lịch. Trang in không lấy đề từ cache cũ để bỏ qua quyền.
- Khi bắt đầu từ UI, POST /api/exams/:id/attempt xác nhận phiên bản, quyền/PIN, thời gian và cấp HMAC gắn lượt, đề, người dùng, phiên bản. Đồng hồ lấy mốc máy chủ, deadline là min(thời lượng, hạn nộp); giữ token và deadline khi tải lại. Grace 15 giây để nhận tự nộp qua mạng; xét giờ nhận request phía server, không tin timestamp gửi từ client.
- Kiểm tra hạn trong giao dịch khóa đề trước chấm/ghi bài; retry đã ghi trả bài gốc trước khi kiểm tra hạn. Nếu quá hạn/tokens không hợp lệ, không ghi điểm mới. Có thể tải JSON câu trả lời từ sảnh sau khi đóng đề với đúng danh tính, kể cả khi GET không trả câu hỏi. Không ghi đè con trỏ bản nháp nếu nội dung đề thay đổi; tải bản nháp rồi dùng thẻ mới cho lượt khác.
- Tương thích client cũ chưa gửi token: máy chủ vẫn áp dụng lịch tuyệt đối (không grace), chưa xác minh thời lượng riêng. Token không phải sổ lượt thi bền vững; có thể yêu cầu lượt mới hoặc bỏ token qua API cũ trong cửa sổ mở. Cần thiết kế lưu lượt thi phía server/phiên bản giao đề để cưỡng chế thời lượng và số lượt thật sự. Hạn thay đổi trong lúc làm được kiểm soát khi nộp; chưa có đồng bộ trực tiếp. Bản nháp là sessionStorage cùng thẻ, không đồng bộ thiết bị, bản nháp từ bản phát hành cũ chưa có chỉ mục sảnh. Bài nộp mất kết nối quá hạn chỉ tải được bản nháp; không ghi điểm ngoài hạn. Không thu hồi câu hỏi đã tải trước khi đóng.
- PIN hiện vẫn theo chính sách trước; không thay bí mật.

## Nghiệm thu
- Test red ban đầu: GET rò câu hỏi trước/sau lịch, giáo viên có thể nộp ngoài giờ. 5 test lịch mới pass sau sửa (bao gồm token bị sửa, binding, biên grace, thời lượng, idempotency và preview). TypeScript, toàn bộ Vitest 218 pass, 6 opt-in PostgreSQL pass riêng (224 tổng), production build pass. Test PostgreSQL bổ sung: chặn nộp song song với giao dịch đóng lịch.

- Localhost production build + PostgreSQL 17.5 dùng DB giả lập và Chromium: 1280×800 và 390×844 pass luồng mở/đóng, chặn trang in, cap đồng hồ, giữ token sau reload, từ chối nộp muộn, tải bản nháp sau reload, tự nộp khi hết giờ và retry. Hồi quy phiên bản, xuất dữ liệu Owner, cleanup, xóa đề và công bố kết quả đều pass ở cả hai viewport (12/12 lượt). Lần chạy đầu báo mã INVALID thay vì ENDED khi giáo viên đóng lịch về quá khứ; đã ưu tiên thông báo hết hạn chính xác, chạy lại toàn bộ gate thành công.

## Kế tiếp
1. P0: trạng thái hệ thống khi DB chưa xác nhận, bỏ fallback demo và thao tác thành công giả.
2. P0: bảo vệ lưu soạn đề từ hai phiên; thiết kế lượt thi bền vững và giao đề/lớp trên DB QA, không migration production khi chưa được phép.
3. P1: UI giáo viên, mobile, lịch giao bài; kiểm chứng import PR #1 riêng.
