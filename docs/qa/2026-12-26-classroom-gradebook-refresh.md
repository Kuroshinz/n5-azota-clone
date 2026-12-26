# Classroom QA: avoid mixing fresh workspace totals with stale grade rows
- Sổ điểm đã mở có thể cũ hơn số lượng nộp bài vừa tải lại. Khi giáo viên bấm Làm mới danh sách, đóng bảng điểm cũ và xóa thông báo xuất cũ, không sửa/xóa điểm hoặc bài làm. Mở lại sổ điểm để lấy snapshot mới, còn phản hồi đã xác nhận của gia hạn/thu hồi vẫn được giữ.
- Browser kiểm tra giáo viên đang xem bảng điểm, học sinh khác nộp bài; làm mới danh sách thấy tổng 1/2, bảng điểm cũ không còn; mở lại thấy đúng 10/10, lượt thu hồi vẫn giữ, CSV vẫn xác minh mới. Desktop/mobile với dữ liệu giả.
- Đồng bộ lớp từ bcec763; cả gate classroom và core còn chờ. QA-only, không thay đổi schema/cấu hình DB production.
