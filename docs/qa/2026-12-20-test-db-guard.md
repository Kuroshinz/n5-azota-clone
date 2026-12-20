# P0 — Fail-closed bảo vệ dữ liệu khi chạy Vitest

Base `e71b697` (QA clock); main `d034a7e` chưa đổi. Các test API mặc định có thể ghi dữ liệu nếu vô tình chạy với `DATABASE_URL` production. Bốn test PostgreSQL opt-in trước đây chỉ dựa vào regex có thể chấp nhận tham số URL. Không thay code runtime, schema hay cấu hình/bí mật DB production.

- Vitest config kiểm tra trước khi tải test modules: hoặc không có DB URL, hoặc cờ QA rõ ràng + PostgreSQL 127.0.0.1:port và tên chính xác `zenox_qa_delete` / `zenox_qa_classroom`; không nhận query, fragment, hostname khác, port sai, URL thứ hai. Classroom URL phải khớp URL chính. Kiểm tra lại trong mỗi test worker. Các test opt-in chia sẻ guard. DB mặc định được đặt rỗng trong worker để không vô tình lấy env của Prisma client dùng chung.
- Từ chối các tệp dotenv có thể được Vite/Prisma/Next tải trong worktree test; chỉ kiểm tra tên tệp, không đọc nội dung. Chạy từ bản sao sạch, không sao chép file env production. Không ghi/xóa dữ liệu production, không sử dụng tunnel trỏ loopback sang production. Guard URL không thể chứng minh server loopback không bị port-forward; phải tạo instance PostgreSQL disposable thật.
- RED/GREEN 3 test guard; thử process startup với URL giả `db.invalid` và local URL thiếu cờ: từ chối trước khi chạy suite, không in chuỗi URL/mật khẩu giả. Không kết nối tới host giả. TypeScript pass, toàn bộ Vitest 274 pass/13 opt-in skipped, production build pass. Các test PostgreSQL thực vẫn chưa chạy trong môi trường thiếu PostgreSQL; browser scripts vẫn bị blocker Chromium, không deploy main.
- Kế tiếp: chạy lại cả 3 script browser mới và hồi quy trên clean instance + PostgreSQL thật; nếu đủ quyền có thể dùng runner CI tách biệt, không secret/config production, không deploy; chỉ FF main sau toàn bộ gate.

## Gate hoàn tất 20/12/2026 (UTC+7)

- GitHub Actions [run 50560763753](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50560763753), QA head `e721375`: TypeScript pass, Vitest **274/274** không DB + **13/13** opt-in PostgreSQL, production build pass; 14 script Chromium chạy trên Next production localhost (1280×800 + 390×844) **28/28**. Đã đọc log từng viewport, tất cả step success. Không cấu hình hay dữ liệu production.
- Hai lượt trước thất bại do fixture CI: thiếu SQL recovery-code trong DB mới; trùng tiền tố số điện thoại giữa script lịch thi và đọc đề. Giải quyết bằng SQL hiện có chỉ trên DB disposable, và đổi hai prefix riêng của script đọc đề. Không sửa dữ liệu thật.
- Handoff: nhánh runtime giữ chính xác source/tests của head đã kiểm thử, ngoại trừ workflow CI chạy riêng trên QA và tài liệu này. Đủ điều kiện fast-forward main nếu HEAD vẫn `d034a7e`; xác minh lại trạng thái Vercel sau push. Lớp học vẫn là prototype QA riêng, chưa được phép migrate.
