# P0 — Chống ghi đè khi hai phiên cùng sửa đề

Base `0ca2c4b` (main). PR import #1 đang draft độc lập; PR #2 đã merge. Không thay schema, bí mật/config hay dữ liệu production.

- Tách `editRevision` khỏi `examVersion` dùng khi chấm thi. HMAC của toàn bộ nội dung đề được lưu, gồm tiêu đề, thời lượng, chủ đề, trạng thái công khai, cấu hình và digest PIN. Chỉ cung cấp phiên bản chỉnh sửa cho người có quyền quản lý; không cung cấp PIN/digest hay phiên bản chỉnh sửa cho thí sinh. Metadata thay đổi không làm mất hiệu lực phiên bản câu hỏi của thí sinh đang thi.
- So sánh phiên bản từ trình soạn, modal cấu hình và sửa nhanh Owner/Admin trên snapshot có quyền; kiểm tra lại cả nội dung trong transaction khóa đề. Reject 409 trước khi ghi đè. Giữ nội dung chưa lưu trên màn hình, cảnh báo đối chiếu ở thẻ khác hoặc đóng/mở lại. Modal mở từ dữ liệu chi tiết mới nhất, không dùng trạng thái cũ trong danh sách.
- Publishing với ID đã có nhưng không có revision không được overwrite; nếu mất phản hồi lưu, mở danh sách kiểm tra. Không xoá bản ghi hoặc tạo thêm ID trong retry.
- Bảo vệ PIN trong bộ nhớ phát triển: chỉ cập nhật digest sau khi điều kiện lưu đã đạt. Sửa modal cấu hình mobile để phần thân cuộn độc lập trước footer.
- Giới hạn: PUT từ API/client cũ chưa gửi revision vẫn tương thích; kiểm tra full snapshot đọc tại đầu request nhưng không chứng minh snapshot cũ từ tab đó. Revision là dấu vân tay nội dung DB, không phải audit log đơn điệu; nếu nội dung thay đổi rồi trở về chính xác như cũ thì không tạo xung đột. Các sửa đổi chưa lưu chỉ giữ trên màn hình, chưa có auto-merge hoặc đồng bộ đa thiết bị. Với PIN plaintext cũ, migration có thể làm revision cũ hết hiệu lực; tải lại để tránh ghi đè.

## Nghiệm thu
- 5 test API red trước sửa; pass sau sửa. Kiểm thử bảo vệ phiên bản chỉnh sửa cho manager, kiểm tra PIN thay đổi, reject publish retry, malformed revision, tách version chấm. Kiểm thử PostgreSQL bổ sung giữ schedule của transaction cạnh tranh.
- Lần thử browser đầu ở mobile phát hiện checkbox trong modal cấu hình bị footer che khuất; đổi vùng cuộn riêng, kiểm thử lại toàn bộ gate.

- Gate cuối: TypeScript pass; toàn bộ 226 unit Vitest pass, 7 opt-in PostgreSQL pass (233 tổng); production build pass. Localhost PostgreSQL disposable + Chromium 1280×800/390×844: 16/16 lượt browser, gồm hai thẻ chỉnh sửa, xung đột modal và Owner, thử lưu revision mới, bảo toàn dữ liệu, retry create, không tràn ngang; hồi quy lịch thi, version, admin health/export/cleanup, xóa đề, công bố kết quả đều pass.

## Tiếp theo
- P0: kiểm tra quyền/PIN ngay trong transaction nộp bài để tránh race khi giáo viên đổi trạng thái.
- P0: lượt thi bền vững, lớp học và giao đề cần mô hình dữ liệu có ownership/membership/assignment; thiết kế và thử trên DB QA trước, không thay schema production khi chưa được phép.
