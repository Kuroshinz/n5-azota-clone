# P0 — Xác thực lại quyền tài khoản từ PostgreSQL

Base `e1cfdf6`, nhánh QA `qa/auth-revalidation-20261218`. Không đổi schema, bí mật hoặc cấu hình DB. Mọi kiểm thử ghi vào DB localhost giả lập.

- JWT chỉ xác định ID người dùng; API đọc lại role, tên, điện thoại từ DB theo request. Hạ quyền/khóa bằng xóa tài khoản lập tức loại bỏ quyền cũ ở API; quyền cấp mới có hiệu lực kể cả với token hiện hành. Không dựa vào claim điện thoại Owner cũ. Giữ nguyên quy tắc Owner hiện hữu.
- DB mất kết nối: lỗi 503 chung, không trả dữ liệu riêng hoặc tạo tài khoản giả trong memory khi DB đã cấu hình; production không có DB cũng không đăng ký/đăng nhập giả. Lỗi đăng ký trùng giữ thông báo nghiệp vụ.
- Token không còn hợp lệ không được âm thầm biến lượt thi/nộp bài thành khách. Trả 401 `AUTH_SESSION_INVALID`, giữ bản nháp và tải bản nháp trong màn hình đang làm bài; khách thực sự vẫn làm/nộp bài như cũ.
- Không thay thiết kế giao diện hoặc chính sách đăng nhập. Role được kiểm tra mỗi request, chưa khóa đồng thời với mọi mutation; chưa thu hồi JWT khi đổi mật khẩu hoặc logout ở thiết bị khác, chưa phục hồi bản nháp theo tài khoản đã xóa sau reload.

## Nghiệm thu
- 6 test hồi quy red trước sửa, green sau sửa. TypeScript, toàn bộ Vitest 234 test + 8 PostgreSQL opt-in (242/242); production build thành công.
- Chromium localhost 1280×800 và 390×844: đăng ký tài khoản, cấp/hạ quyền qua Owner, dùng cùng token cũ; truy cập quản trị và đáp án bị từ chối sau hạ quyền, reload rời Admin. Xóa tài khoản thử nghiệm chưa có dữ liệu trong lúc thi: nộp 401, không có điểm, bản nháp tải đúng đáp án; yêu cầu lượt thi cũng bị từ chối, khách thật vẫn chấm. Không tràn ngang.
- Hồi quy quyền thi, revision editor, lịch thi, version, admin health/export/cleanup, xóa đề và công bố kết quả: 20/20 lượt desktop/mobile (gồm 2 lượt mới).
- Mọi dữ liệu giả lập trong PostgreSQL localhost. Không truy cập ghi/xóa production.

## Kế tiếp
P0: chặn xóa tài khoản có đề hoặc bài nộp (FK SetNull có thể làm mất liên kết và mở quyền guest); xử lý bulk atomically. Sau đó mô hình lớp/giao đề/lượt thi bền vững ở DB QA; không migration production.
