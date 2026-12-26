# P0 — lưu đáp án ngay trong sự kiện nhập
- Trước đây đáp án được lưu trong React effect sau render. Khi rời thẻ/thu bài ngay sau một thao tác, listener cũ có thể đọc bản đáp án trước đó. Lưu đáp án mới bằng cùng một ref ngay trong handler, dùng sheet đó khi xuất hoặc gửi bài; giữ nguyên khóa lượt, phiên bản, so-sánh-và-ghi, không ghi đè xung đột.
- Guard rời trang được đăng ký khi đang làm bài thật, đọc trạng thái lỗi lưu/xung đột/gửi bài từ ref đồng bộ; lỗi quota ngay cùng event cũng cảnh báo. Không thay đổi behavior preview hoặc thời gian thi. Tránh lặp ghi byte/index y hệt khi effect chạy tiếp, vẫn xác minh snapshot trước.
- QA desktop/mobile: hai thao tác trong một JS task rồi kiểm tra ngay sessionStorage, reload cùng attempt; quota failure và beforeunload cùng event, xuất in-memory đúng 2 đáp án, nộp đúng 1 kết quả. Regression cũ giữ nguyên.
- Giới hạn: sessionStorage chỉ theo thẻ, không thay thế bản nháp server hoặc chống mất thiết bị; trình duyệt mobile có thể không hiển thị beforeunload. Chỉ localhost DB giả lập, không schema/config/secret hoặc dữ liệu production.
- QA-only cho tới khi tất cả gate đạt.

Gate 51917403640 (c2bd7f8): SUCCESS — TypeScript, 492 + 81 Vitest, production build, 120 Chromium localhost desktop/mobile flows. Same-task input persisted before effect, reload restored exact attempt, immediate quota failure guarded exit; in-memory backup and submit preserved both answers and one grade. Runtime source/scripts/tests/public match QA.
