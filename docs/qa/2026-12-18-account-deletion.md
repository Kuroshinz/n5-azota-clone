# P0 — Bảo toàn liên kết dữ liệu khi xóa tài khoản

Base `e57bccb` (auth revalidation, Vercel success; login HTTP 200). Nhánh `qa/protect-account-records-20261218`.

- FK hiện hành có `ON DELETE SET NULL`: xóa tài khoản học sinh có thể biến kết quả riêng tư thành link khách; xóa giáo viên làm mất chủ đề. Không đổi schema, thay vào đó chặn xóa tài khoản có bất cứ đề/bài nộp nào.
- Xóa đơn/hàng loạt dùng transaction READ COMMITTED, khóa actor và target theo thứ tự ID, kiểm tra lại role/Owner và số liên kết sau khóa. FK insert đồng thời phải hoàn tất trước khi đếm hoặc thất bại sau khi account bị xóa. Danh sách chứa tài khoản được bảo vệ, mất quyền, không còn tồn tại hoặc có dữ liệu: trả lỗi, không xóa một phần. Trùng ID được gộp; cap 500 mỗi yêu cầu; DB không khả dụng không báo thành công giả.
- Admin hiển thị quy tắc trước khi xóa và lỗi cụ thể. Browser QA tìm được lỗi tràn ngang 419/390 khi tên và số điện thoại dài cộng badge vai trò; sửa flex/wrapping ở thẻ người dùng và toast. Không thay đổi giao diện Zenox ngoài thông báo và responsive.

## Nghiệm thu
- 5 test red trước sửa, sau sửa 7 test route pass, gồm actor bị hạ quyền trong transaction, danh sách lỗi và DB lỗi. TypeScript, toàn bộ Vitest 241 + 11 opt-in PostgreSQL (252/252), production build pass.
- PG localhost: giữ authorId/userId, xóa nhóm atomic; chờ transaction đang tạo đề hoặc đang ghi bài nộp rồi từ chối xóa. 3 test mới + 8 hồi quy trước.
- Desktop 1280×800/mobile 390×844: xóa hỗn hợp bị chặn, UI báo đúng, tài khoản rỗng vẫn xóa, học sinh vẫn xem được bài của mình và khách không xem được kết quả; không tràn ngang sau sửa. Hồi quy auth, quyền nộp, revision, lịch, version, admin health/export/cleanup, xóa đề, công bố điểm: 22/22 lượt browser pass.
- Mọi test dùng DB giả lập localhost; không ghi/xóa dữ liệu production, không đổi bí mật hay cấu hình.

## Kế tiếp
Lớp/giao đề/lượt thi bền vững: phát triển riêng trên QA, snapshot danh sách được giao và đáp án, khóa quyền xem, deadline server, idempotent grade. Chưa migration production. Xóa mềm/ẩn danh hóa tài khoản có dữ liệu cần chính sách riêng; không tự triển khai thao tác hủy liên kết. Những dữ liệu đã mất liên kết trước đây không thể tự phục hồi.
