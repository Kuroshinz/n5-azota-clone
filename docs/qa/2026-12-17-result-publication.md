# P0 — Nhất quán công bố điểm và quyền xem bài nộp

Base: `895d74a` main, đã kiểm tra nhánh QA trước và PR #1 (`400336b`, import answer evidence, chưa tích hợp nên không sửa chồng lên phần import).

## Thay đổi
- Dùng cùng quy tắc công bố ở POST nộp bài, GET theo bài nộp, lịch sử cá nhân, danh sách theo đề và bảng xếp hạng. Điểm ẩn trả về null, giữ nguyên điểm thật trong dữ liệu; điểm trung bình bỏ qua giá trị chưa công bố.
- Chế độ chỉ điểm không trả về câu hỏi, rawText, lời giải hoặc đáp án; khi công bố đầy đủ mới gửi nội dung chi tiết.
- Chủ đề/Admin/Owner vẫn xem được bài nộp và điểm đầy đủ; bài nộp có tài khoản chỉ người nộp hoặc người quản lý được mở. Không trả số điện thoại/email của học sinh cho người xem thường.
- BXH đề riêng/PIN chỉ người quản lý truy cập; BXH điểm ẩn không cung cấp dữ liệu và không xuất CSV. Không liệt kê ID bài nộp khách, nhưng giữ nhận diện bài của mình khi có link trực tiếp.
- Tương thích link kết quả khách đã có; ID mới không có attemptId dùng UUID. Link khách vẫn là liên kết mang quyền xem, không nên chia sẻ công khai; chưa thay thế bằng token phiên có thể thu hồi.
- Trang kết quả không đọc hoặc ghi bộ nhớ local để tránh hiện đáp án/điểm cũ sau khi đổi quyền; không hiển thị chứng nhận khi ẩn điểm. Cache-Control riêng, no-store.
- Không thay đổi schema, cấu hình hoặc dữ liệu DB production.

## Nghiệm thu 17/12/2026
- TypeScript `npx tsc --noEmit`: đạt.
- Vitest toàn bộ: 41 files / 198 tests đạt (4 tình huống hồi quy mới).
- `npm run build`: đạt.
- Chromium localhost 1280×800 và 390×844: tạo tài khoản giả, tạo đề giả, học sinh chọn Bốn và nộp; ẩn điểm trong kết quả/lịch sử/BXH; khách không đọc được bài tài khoản; đổi sang chỉ điểm rồi đầy đủ và tải lại; xác nhận điểm 10, lời giải, highlight BXH; giáo viên vẫn xem đầy đủ sau khi ẩn điểm; khách nộp và mở kết quả; không tràn ngang ở các màn hình kết quả/lịch sử/BXH. Cả hai kích thước đạt.
- QA dùng Next dev, JWT_SECRET sinh ngẫu nhiên cho tiến trình, không DATABASE_URL/DIRECT_URL. Chromium được cài độc lập ngoài repo; không thay package ứng dụng. Script: `scripts/qa-result-publication.cjs` (chạy với Playwright có sẵn, localhost QA riêng, QA_PORT tùy chọn, QA_CHROMIUM_PATH tùy chọn).
- Chưa chạy integration PostgreSQL thật; không dùng dữ liệu production.

## Tiếp theo
1. Bảo toàn bài nộp khi xóa đề ở tất cả API (kể cả admin), kiểm tra race nộp bài/sửa đề.
2. Chuẩn hóa giới hạn thời gian gửi bài phía server và cơ chế version đề; cần thiết kế tương thích schema hiện có.
3. Quản lý lớp/giao bài với dữ liệu giả lập, trình bày đề xuất migration riêng.
