# P0 classroom QA — bảo vệ bản nháp chưa lưu khi đổi bài/rời phòng
- Nhánh 7765d78: core 51912231838 SUCCESS (509 regular + 81 PG, 118 browser), classroom 51912231858 SUCCESS (509 + 36 PG, 4 browser). Đồng bộ main fb95bb5, gate 51911613197 SUCCESS (491 + 81 Vitest, 118 browser) và Vercel success.
- Nếu localStorage lỗi hoặc xung đột có câu trả lời trong RAM, xác nhận trước khi về danh sách, mở bài giao khác, bấm link điều hướng/đăng xuất hoặc reload/đóng tab. Hủy xác nhận giữ nguyên câu trả lời, không phát sinh lượt mới. Bản nháp đã lưu an toàn không cần cảnh báo. Bản nháp in-memory dùng cùng ref khi lưu, xuất và nộp.
- Fixture desktop/mobile: quota error trong input event, beforeunload đồng bộ, từ chối ba lối rời, kiểm tra không có attempt thứ hai, xuất đáp án và nộp 10/10 đúng một lần. Bảo vệ là best-effort, browser mobile/back navigation có thể bỏ qua cảnh báo; không thay cho lưu phía máy chủ.
- Chỉ nhánh QA, không kích hoạt classroom, không đụng schema/cấu hình DB production. Chờ cả hai gate.

Đồng bộ main 1e93b40 (c2bd7f8, gate 51917403640 SUCCESS: 492 + 81 Vitest, 120 browser) và hồi quy bảo vệ đáp án đồng bộ.

Follow-up: apply true/false deltas against the current answer ref rather than
rendered previous subanswers, and add a second question to the quota/exit
fixture. Six synchronous part inputs must preserve all four values, including
false; failed storage, cancellation, export and official grade must preserve
both questions. QA only; no class production activation.
