# P0 — Ranh giới quyền với đề thi và chế độ làm thử

Base: `b3118fc` (`main`, đã bao gồm `f331ec8`, lịch sử sửa câu hỏi và phân phối lại điểm). Các nhánh QA trước đó đã nằm trong main.

## Đã thực hiện
- Làm thử chỉ dành cho chủ đề hoặc Admin/Owner; kiểm tra quyền tại API, không chỉ cờ URL. Khách và tài khoản khác không được chấm thử. Từ màn hình bị từ chối có thể vào phòng thi thông thường.
- Giáo viên được làm thử ngoài lịch thi và nhận điểm ngay trong phiên hiện tại; không tạo bản ghi bài nộp, không chuyển đến URL kết quả không tồn tại. Kết quả làm thử không được giữ sau tải lại.
- Nhân bản có chứa đáp án nên chỉ chủ đề/Admin/Owner được thực hiện, kể cả đề công khai; chỉ báo thành công khi lưu bền vững.
- Đề lịch sử không có authorId chỉ được quản trị viên sửa/xóa; tài khoản khác không được chiếm quyền bằng POST/PUT/DELETE.
- Không đụng schema, migration, dữ liệu, bí mật hay cấu hình DB production.

## Nghiệm thu 17/12/2026
- Red/green: 3 kiểm thử hồi quy ban đầu tái hiện lỗi; sau sửa và thêm kiểm thử dữ liệu đầu vào, 5/5 trường hợp mới đạt.
- `npx tsc --noEmit`: đạt.
- `npm test`: 40 files, 194 tests đạt.
- `npm run build`: đạt (Prisma generate + Next.js production build).
- Chromium localhost 1280×800 và 390×844, dữ liệu giả lập, DATABASE_URL không đặt: đăng ký, xuất bản đề giả, làm thử chọn đáp án, nộp, nhận 10/10, không tăng số bài nộp, làm thử lại, kiểm tra tràn ngang; khách không vào preview nhưng thi thường và nộp được; tài khoản khác bị từ chối nhân bản/sửa/xóa; chủ đề vẫn nhân bản được. Đạt.
- Môi trường kiểm thử chạy Next dev với JWT_SECRET ngẫu nhiên chỉ tồn tại trong tiến trình, không kết nối PostgreSQL. Không kiểm thử DB production.

## Đợt tiếp theo
1. P0: chính sách công bố điểm/đáp án nhất quán giữa POST nộp bài, GET kết quả, lịch sử, xếp hạng và xuất; kiểm tra quyền truy cập bài nộp của người khác và rawText đã chứa đáp án.
2. P0: bảo toàn bài nộp khi xóa đề, chống tranh chấp giữa nộp bài và cập nhật câu hỏi, thiết kế phiên bản/lịch giao đề. Không thay đổi schema/cấu hình DB production trước khi được phép.
3. P1: quản lý lớp và giao bài — tiếp tục thiết kế/test với dữ liệu mô phỏng trước khi đề xuất migration.
