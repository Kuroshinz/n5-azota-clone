# P0 — Kiểm tra quyền nộp bài theo snapshot đã khóa

Base `64efdef` (main, Vercel success). Không thay schema/bí mật/cấu hình DB hoặc ghi dữ liệu production; PostgreSQL localhost disposable.

- API nộp bài vẫn xác thực sơ bộ; thêm kiểm tra quyền dựa trên row DB đã khóa chung với lịch thi, phiên bản câu hỏi và ghi bài. Nếu giáo viên chuyển riêng tư, đổi PIN hoặc chuyển chủ trong lúc request chờ lock, kiểm tra lại từ row mới; không chấm/ghi bài khi quyền hiện tại không hợp lệ. Chỉ server truyền quyền quản trị đã xác thực; tác giả được đối chiếu theo row hiện tại. Ticket PIN kiểm tra trực tiếp trên digest đã đọc trong transaction (không gọi lại DB/migrate PIN từ transaction để tránh lock chéo).
- Mã lỗi 403 `EXAM_ACCESS_CHANGED` thống nhất cho từ chối ban đầu hoặc khi quyền đổi trong transaction. UI bảo toàn bản nháp và cung cấp nút tải; khi reload đề không truy cập được, không hiển thị nhầm đề minh họa mặc định. Sảnh lỗi cho tải bản nháp ở cùng thẻ, đúng tên/lớp hoặc tài khoản ban đầu; khi giáo viên mở lại, tiếp tục lượt và xác nhận nộp nếu vẫn trong hạn.
- Retry giữ idempotency khi quyền đang hợp lệ; nếu quyền đã bị thu hồi, không trả grade mới và xử lý lại sau khi được cấp quyền. Không thu hồi câu hỏi đã xem trước đó, chưa lưu lượt bền vững, chưa đồng bộ bản nháp đa thiết bị. Quyền dựa trên token đăng nhập hiện hành (chưa thực hiện revocation JWT theo role thay đổi).

## Nghiệm thu
- 2 test red trước sửa: service chấm đề riêng tư hoặc ticket PIN đã hết hiệu lực vì đổi PIN. Sau sửa pass, có quyền tác giả và PIN hiện tại vẫn chấm đúng; 228 unit Vitest + 8 opt-in PostgreSQL (236 tổng), TypeScript và production build pass.
- PostgreSQL local: giao dịch cùng lúc chuyển đề thành riêng tư, request nộp chờ khóa phải bị từ chối và số bài nộp bằng 0.

- Localhost production build + Chromium 1280×800 & 390×844: đổi đề sang riêng tư sau khi học sinh chọn đáp án; nộp 403, không có điểm; reload màn hình lỗi, tải JSON bản nháp đúng lượt; mở lại đề, nộp lại được điểm đúng, duy nhất một bản ghi. Kiểm tra không tràn ngang. Hồi quy edit revision, lịch thi, version, admin health/export/cleanup, xóa đề, công bố kết quả: 18/18 lượt browser pass.

## Kế tiếp
- P0: thiết kế lượt thi bền vững + lớp, giao đề, thành viên/snapshot assignment ở DB QA, chưa migration production. 
- P1: xem xét giới hạn lượt thi/PIN/ticket, phiên đăng nhập khi vai trò thay đổi, trải nghiệm giáo viên và mobile, PR import draft độc lập.
