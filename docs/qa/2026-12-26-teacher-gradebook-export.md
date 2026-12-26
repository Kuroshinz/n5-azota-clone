# P0 — xuất bảng điểm và thống kê câu từ snapshot có quyền mới nhất

- Khi xuất CSV bảng điểm hoặc thống kê từng câu, đọc lại cùng snapshot đề và bài nộp qua API được khóa actor; nếu quyền thay đổi, sai tài khoản hoặc lỗi mạng, không xuất cache cũ, ẩn dữ liệu và cho thử lại.
- Áp dụng cùng bộ chọn lần thi, lọc, tìm kiếm và sắp xếp trên snapshot mới; nếu bộ lọc đổi trong lúc chờ, không xuất bất ngờ. Không tính lại hay ghi điểm. Giữ chống công thức CSV.
- Fixture riêng desktop/mobile: bài mới sau lúc mở bảng điểm, lọc lần gần nhất không xuất bài cũ, thống kê câu khớp snapshot; đổi cookie và 503 chặn xuất; khôi phục đúng tài khoản, không đổi bản ghi điểm. Chờ gate đầy đủ.
- Không đổi schema, config, bí mật hoặc dữ liệu production. Nội dung đã nhìn thấy hoặc tải trước đó không thể thu hồi.
