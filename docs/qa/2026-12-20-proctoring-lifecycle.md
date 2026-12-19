# P0 — Vòng đời giám sát khi làm bài

Base main `d034a7e`; PR import #1 vẫn draft, không tích hợp. Khác với batch chuẩn hóa telemetry lịch sử (`9ee3ca8`), batch này bảo vệ phía client trong lúc thi.

- RED trên hook cũ: đổi callback sau một lượt render làm bộ đếm từ 1 về 0 vì effect tạo lại sensor. Giữ sensor xuyên suốt phiên làm bài, cập nhật handler bằng ref; dùng report trực tiếp tại sự kiện thay vì lấy state cũ cộng 1. Không tính inactivity vào ngưỡng cưỡng chế thu bài (chỉ ghi telemetry), không tạo thêm sự kiện out_screen giả khi nộp.
- Chỉ lên lịch thu bài một lần, khóa trả lời ngay khi ngưỡng đạt; gọi handler nộp mới nhất, hủy timer khi nộp hoặc rời phiên. Nếu máy chủ chưa xác nhận nộp, hiển thị retry và tải bản nháp, không để modal giám sát che thao tác.
- Không thay DB/schema/config/bí mật. Telemetry vẫn là dữ liệu client; reload vẫn khởi tạo sensor mới, chưa có sổ sự kiện bền vững, không được coi là bằng chứng gian lận. Quy tắc thu bài chỉ dựa trên ngưỡng giáo viên đã thiết lập.

## Gate
- RED/GREEN test lifecycle giả lập hook (Node), dùng EventTarget và sensor thật: giữ bộ đếm qua render, callback mới nhận report thật, teardown ngừng sự kiện. 2 test policy ngưỡng; toàn bộ Vitest 265 pass/13 opt-in PostgreSQL skipped; TypeScript pass.
- Chuẩn bị script `scripts/qa-proctoring-lifecycle.cjs` cho localhost desktop 1280×800/mobile 390×844, fake API chỉ trong browser: giữ 2 câu trả lời qua 2 sự kiện, chỉ thu đúng ngưỡng, retry cùng attempt ID/report, không tràn ngang. Chưa chạy được vì `/usr/bin/chromium` là wrapper thiếu executable; PostgreSQL cũng không có trong môi trường này, tải gói bị lỗi TLS/503. Không thay cấu hình hoặc bỏ qua kiểm tra bảo mật để lấy package. Chưa đủ gate để merge/deploy production.
- Production build pass; localhost production HTTP 200 ở shell đề thi và login (không thay thế browser gate). Main giữ nguyên, Vercel status `success` cho `d034a7e`.
