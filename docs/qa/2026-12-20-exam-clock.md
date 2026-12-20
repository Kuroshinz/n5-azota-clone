# P0 — Đồng hồ thi công khai theo mốc server và thời gian đơn điệu

Base QA `f81867d`, main `d034a7e`. Khác với batch classroom clock, thay đổi này dành cho trang làm đề công khai `/exam/:id`. Trước đây `Date.now() + offset` có thể nhảy tiến/lùi khi đồng hồ thiết bị/NTP thay đổi; nhảy tiến có thể thu bài quá sớm, nhảy lùi hiển thị còn thời gian dù hạn thực tế không đổi.

- Mốc serverNow từ GET đề hoặc cấp token lượt + thời gian trôi qua `performance.now()`, không phụ thuộc thay đổi đồng hồ hệ thống sau khi sync. Hạn từ token hoặc bản nháp cũ giữ nguyên, không cấp thêm thời gian hay lượt mới. Khi thẻ hiện lại hoặc mạng online, xác nhận mốc server mới bằng GET no-store có ticket hiện tại, không thay câu hỏi/đáp án/hạn; hủy request cũ hoặc lúc rời trang. Server vẫn là nguồn quyết định cuối cùng khi nộp.
- Nếu mạng mất hoặc OS tạm dừng monotonic clock trong lúc ngủ, thời gian hiển thị có thể chậm cho tới lần sync thành công; không kéo dài deadline trên DB. Độ trễ mạng còn ảnh hưởng sai lệch nhỏ. Không thay đổi server/token/schema/config, không ghi dữ liệu production.

## Gate
- RED tái tạo `Date.now()+offset` cũ: 2/2 fail khi đổi wall clock hoặc chỉ elapsed tăng; GREEN 2/2; 15/15 Vitest có liên quan (clock, draft, schedule). TypeScript pass; full Vitest 271 pass/13 opt-in PostgreSQL skipped; production build pass; localhost shell đề và login HTTP 200.
- `scripts/qa-exam-clock.cjs` thiết kế desktop 1280×800/mobile 390×844, fake API: nhảy giờ client ±1 ngày không thu bài sớm, vẫn chọn đáp án; server sync khi hiện lại thu đúng hạn, retry/draft giữ đáp án mới nhất, cùng ID và deadline. Đã thử chạy trên localhost nhưng Chromium executable thiếu như các batch trước; PostgreSQL cũng chưa khả dụng. HTTP smoke không thay thế desktop/mobile functional gate. Chưa merge main/deploy production.
- Kế tiếp: tại môi trường có Chromium và PostgreSQL disposable, chạy cả 3 script mới, các script hồi quy schedule/payload/access/version/telemetry/read và 13 test opt-in PostgreSQL; chỉ FF main khi tất cả pass và main chưa đổi. Giữ nguyên QA classroom chưa được phép migration.
