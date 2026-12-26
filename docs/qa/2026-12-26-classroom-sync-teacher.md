# Classroom QA — ẩn đáp án/sổ điểm cũ khi không xác nhận được

- Nhánh c723e9c: classroom 51898076250 PASS (498 regular + 36 PostgreSQL classroom, 4 browser); core 51898076211 PASS (498 regular + 81 PostgreSQL, 104 browser). Đồng bộ main 0358bc1 (result action, secondary retry và teacher count) mà không thay đổi schema/cấu hình DB.
- Đóng riêng bảng điểm/đáp án đang hiển thị khi yêu cầu đọc lại thất bại (mạng, 503, quyền thay đổi); không hủy bài thi, bản nháp hoặc kết quả đã lưu. Action xuất CSV vẫn cần dữ liệu mới.
- QA bổ sung: mở đáp án, trả 503, ẩn panel, retry khôi phục; sổ điểm mở, xuất khi 503 không tải và ẩn panel, mở lại rồi xuất đúng phiên bản và điểm. Hai viewport. Chờ gate classroom + core; không đưa schema vào main.
