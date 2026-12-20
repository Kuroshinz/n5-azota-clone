# P0 — Bảo toàn danh tính lượt thi khi phiên đăng nhập thay đổi

Base: `5f0a64f` (đã vượt full localhost gate và Vercel success). Không đổi schema, bí mật hoặc cấu hình DB.

- Giữ cổng AuthContext đã có từ main (chưa xác thực xong thì chưa mount ExamSession); bổ sung chặn hai lần start đồng thời. Trình duyệt gửi danh tính mong đợi (user ID hoặc null cho khách), máy chủ chỉ phát lease/nộp bài nếu phiên xác thực thực sự khớp. Trường mới tùy chọn để client cũ không bị hỏng. Danh tính thực vẫn lấy từ phiên máy chủ, không tin ID client; chữ ký lease và các kiểm tra quyền/phiên bản/thời gian hiện có giữ nguyên.
- Giữ tên, số điện thoại/lớp, identity của lượt đã bắt đầu trong tab, không đổi theo một phiên đăng nhập khác. Nếu cookie thay đổi ở tab khác, trả 409 rõ ràng, không ghi điểm dưới tài khoản khác, giữ nguyên lượt và bản nháp để thử lại sau khi khôi phục đúng phiên. Không phục hồi state câu trả lời của draft đã đọc nếu phát lease bị từ chối.
- Unit/API: mismatch khách/tài khoản/tài khoản khác ở start và submit, không ghi bài, nộp lại đúng danh tính chỉ tạo một kết quả. Browser: AuthContext tải chậm, đổi cookie trước start và trước submit, khôi phục đúng phiên, xác nhận đúng attempt/answers/user/score và chỉ một row; desktop/mobile sử dụng localhost với DB thật nhưng disposable, fixture giả.
- Cổng release: full TypeScript/Vitest/build, 13 opt-in PostgreSQL, 15 scripts Chromium (30 viewport runs). Workflow chỉ trên QA, không đưa vào main. Chỉ promote chính xác runtime tree khi tất cả pass.

- Run 50561620406: TypeScript, 275 Vitest và 13 PostgreSQL, production build đều pass. Browser dừng ở selector sai: main đã có cổng auth ngoài ExamSession, UI hiển thị trạng thái tải thay vì nút bị khóa. Sửa regression test đúng với cổng hiện hữu, bỏ cổng lặp. Chưa promote.

## Gate hoàn tất 20/12/2026
- [Run 50582050972](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50582050972), head `88f9364`: TypeScript, 275/275 Vitest không DB + 13/13 PostgreSQL opt-in, production build, 15 script Chromium trên localhost (1280×800 + 390×844) **30/30** pass.
- Hai viewport xác nhận chặn start khi auth đang tải, từ chối phiên đăng nhập sai ở start/submit, draft không bị overwrite, khôi phục đúng tài khoản và duy nhất một lượt chấm chính thức. QA test trước đó sai selector; sửa phù hợp cổng auth sẵn có của main.
- Runtime handoff chỉ khác head QA ở workflow CI riêng (loại bỏ) và tài liệu này. Fast-forward main từ `5f0a64f` nếu HEAD chưa đổi; không thay schema, secrets hay dữ liệu production.
