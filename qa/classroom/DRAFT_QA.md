# P0 — Bảo vệ bản nháp Classroom đa thẻ (QA only)

Base `101d68b` (deletion integration gate passed). Phát hiện bản nháp JSON hỏng hoặc khác version bị thay bằng answers rỗng khi resume, và localStorage dùng chung giữa các thẻ có thể làm một thẻ cũ ghi đè bài làm mới.

- Phân biệt chưa có draft với dữ liệu hỏng, sai phiên bản, sai câu/đáp án. Khóa sửa/nộp nếu draft không xác minh; luôn cho tải dữ liệu gốc, kể cả byte nguyên văn. Không tự xóa hoặc khởi tạo lại bản nháp.
- Giữ giá trị raw đã đọc, kiểm tra lại trước ghi/xóa, đồng thời nghe storage event để khóa thẻ cũ; nếu khác, giữ cả bản hiện có và bản trong bộ nhớ để xuất riêng. Đây là bảo vệ best-effort trên localStorage (không phải giao dịch atomic giữa hai trình duyệt hoặc thiết bị); bài chính thức vẫn được DB khóa và idempotent.
- Đánh dấu pending trước khi nộp; không đổi câu trả lời khi chưa xác nhận phản hồi, khôi phục pending sau reload. Nếu server trả lỗi xác định chưa nộp (hết hạn/hủy/thu hồi), cho tiếp tục khi được gia hạn phù hợp. Nếu chỉ quota ghi không đủ nhưng bản nháp cũ vẫn đọc và khớp, cho nộp answer đang giữ trong RAM và cảnh báo tải file. Không tạo server-side draft hay thay schema.
- Mọi thao tác POST từ workspace khai báo actor mong đợi; backend xác minh actor thật, từ chối nếu phiên đăng nhập khác. Giữ draft key đã bind lúc start.
- Tests: parse và validate version/câu, chống overwrite/remove khi tab khác đổi, pending resume; browser dữ liệu giả malformed raw download, tab cũ khóa, 503 và retry sau reload, giữ snapshot/grade, toàn bộ class lifecycle desktop/mobile. Không deploy.

## Gate hoàn tất
[Run 50582077319](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50582077319) trên `92d4964`: 281 Vitest không DB, 24/24 classroom SQL/API, TypeScript/build pass, Chromium desktop/mobile 2/2 pass. Kiểm tra byte draft hỏng bằng download, stale tab khóa và giữ draft mới, 503/reload/pending/retry, hồi quy toàn bộ roster, version, gradebook và lifecycle. Chỉ QA.
