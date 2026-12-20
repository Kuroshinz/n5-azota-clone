# P0 — Bảo toàn danh tính lượt thi khi phiên đăng nhập thay đổi

Base: `5f0a64f` (đã vượt full localhost gate và Vercel success). Không đổi schema, bí mật hoặc cấu hình DB.

- Giữ cổng AuthContext đã có từ main (chưa xác thực xong thì chưa mount ExamSession); bổ sung chặn hai lần start đồng thời. Trình duyệt gửi danh tính mong đợi (user ID hoặc null cho khách), máy chủ chỉ phát lease/nộp bài nếu phiên xác thực thực sự khớp. Trường mới tùy chọn để client cũ không bị hỏng. Danh tính thực vẫn lấy từ phiên máy chủ, không tin ID client; chữ ký lease và các kiểm tra quyền/phiên bản/thời gian hiện có giữ nguyên.
- Giữ tên, số điện thoại/lớp, identity của lượt đã bắt đầu trong tab, không đổi theo một phiên đăng nhập khác. Nếu cookie thay đổi ở tab khác, trả 409 rõ ràng, không ghi điểm dưới tài khoản khác, giữ nguyên lượt và bản nháp để thử lại sau khi khôi phục đúng phiên. Không phục hồi state câu trả lời của draft đã đọc nếu phát lease bị từ chối.
- Unit/API: mismatch khách/tài khoản/tài khoản khác ở start và submit, không ghi bài, nộp lại đúng danh tính chỉ tạo một kết quả. Browser: AuthContext tải chậm, đổi cookie trước start và trước submit, khôi phục đúng phiên, xác nhận đúng attempt/answers/user/score và chỉ một row; desktop/mobile sử dụng localhost với DB thật nhưng disposable, fixture giả.
- Cổng release: full TypeScript/Vitest/build, 13 opt-in PostgreSQL, 15 scripts Chromium (30 viewport runs). Workflow chỉ trên QA, không đưa vào main. Chỉ promote chính xác runtime tree khi tất cả pass.

- Run 50561620406: TypeScript, 275 Vitest và 13 PostgreSQL, production build đều pass. Browser dừng ở selector sai: main đã có cổng auth ngoài ExamSession, UI hiển thị trạng thái tải thay vì nút bị khóa. Sửa regression test đúng với cổng hiện hữu, bỏ cổng lặp. Chưa promote.
