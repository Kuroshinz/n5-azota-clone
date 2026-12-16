# Từ soạn đề đến chữa bài · Đề xuất cho Zenox Exam

Đối chiếu ngày 16/12/2026 với Zenox Exam ở commit 2457f0b. Tài liệu mô tả hành vi người dùng và đề xuất thiết kế riêng cho Zenox. Không suy diễn cấu trúc máy chủ iExam từ giao diện.

## Phạm vi bằng chứng

- **Quan sát** qua trình duyệt, gồm các màn hình và trạng thái điều khiển. Chưa ghi dữ liệu, tạo lớp, nộp bài hay kích hoạt thu bài. Tài khoản miễn phí giới hạn một số thao tác. Có nút trên màn hình chưa chứng minh tác vụ chạy thành công.
- **Công bố** từ [giới thiệu sản phẩm](https://iexam.vn/). Các khả năng này cần thử nghiệm riêng.
- **Ảnh** từ dashboard học sinh do chủ dự án cung cấp. Chưa thao tác trong tài khoản học sinh.
- Đã dùng hướng dẫn [REA](https://github.com/morluto/rea) tại 2bcd7e6d1 để tách quan sát và suy luận. REA CLI mở được Chromium nhưng thất bại khi điều hướng trước khi thu được màn hình. Các quan sát dưới đây đến từ trình duyệt tích hợp. Không thu thập mã đề thật, danh sách học sinh hay dữ liệu phiên trong báo cáo.

## Bản đồ chức năng

| Khu vực | Quan sát hoặc nguồn | Ứng dụng cho Zenox |
|---|---|---|
| [Vào thi](https://iexam.vn/exam) | Chuyển giữa thi ngay và đăng nhập tại cùng một trang. Gửi ô trống báo cần ít nhất bốn ký tự. Có chế độ tối. | Thêm ô mã ngay trên trang đăng nhập. Duy trì mã tám ký tự, nhận dạng liên kết và giữ cổng PIN. |
| [Phòng chơi](https://iexam.vn/live) | Nhập ba số thì nút còn khóa. Đủ sáu số thì hiển thị thành hai nhóm ba và bật nút. Không vào phòng thật. | Dùng mã phiên có hạn riêng với mã đề ổn định. Cho phép quay lại đúng phiên sau khi mất mạng. |
| [Đăng ký học sinh](https://iexam.vn/register) và [giáo viên](https://iexam.vn/teacher/register) | Hai biểu mẫu khác nhau. Phía giáo viên bổ sung điện thoại và thông báo xác nhận email. | Cho chọn mục đích học hoặc dạy để cá nhân hóa trang chủ. Giữ nguyên quyền quản trị Admin và Owner. |
| [Tổng quan](https://iexam.vn/teacher/dashboard) | Lịch hôm nay, học sinh đang làm, việc cần xử lý, nội dung nên chữa, học sinh cần hỗ trợ, lớp phụ trách. | Mỗi thẻ mở danh sách đã lọc. Tách rõ không có dữ liệu và không tải được dữ liệu. |
| Học sinh · ảnh | Vào thi nhanh, đề cần làm, tuần học, chuỗi ngày, kho đề, lớp, xếp hạng, lịch sử. | Zenox đã có mã, điểm tuần và lịch sử. Đưa việc sắp đến hạn lên trước danh sách đề tự tạo. |
| [Danh sách đề](https://iexam.vn/teacher/exams) | Lọc theo thời gian và trạng thái khóa, nhóm theo thư mục hoặc lớp, chuyển thẻ/bảng, chọn nhiều. Có mục đã xóa, sao chép mã và link riêng, hình chia sẻ và thương hiệu. | Ưu tiên tìm bằng mã, lọc theo lịch và thùng rác. Tách trạng thái phát hành khỏi quyền công khai. |
| [Kho cá nhân](https://iexam.vn/teacher/my-bank) | Mẫu thư mục theo môn. Giao diện mô tả dùng lại đề bằng bản sao có thể sửa. | Giữ bản gốc và đóng băng bản đã giao. |
| [Thư viện](https://iexam.vn/teacher/library) | Lọc theo môn, chương, bài và tìm kiếm. | Nhập tài liệu do giáo viên sở hữu, ghi nguồn và kiểm duyệt trước khi chia sẻ. |
| [Ngân hàng câu](https://iexam.vn/teacher/bank) | Phân cấp lớp, chương, bài, dạng và bốn mức độ. Tạo ngân hàng bị giới hạn gói. Rút theo ma trận là tính năng công bố. | Gắn nhãn câu từ Word, PDF và Markdown. Kiểm tra số lượng trước khi rút, giữ nhóm chung ngữ liệu. |
| Soạn đề · mở từ danh sách | Mở được trình sửa. Có nhập DOCX, LaTeX, JSON, mẫu theo kỳ thi, thanh định dạng, ảnh, hoàn tác, xem trước, xuất tệp. Nút tạo từ PDF bị vô hiệu hóa. | Bổ sung mẫu, hoàn tác và cảnh báo lỗi theo từng câu. Giữ PDF và Markdown hiện có. |
| Cấu hình đề | Chọn môn, dạng đề, thời lượng hoặc không giới hạn. Có điểm riêng bốn phần, tùy chọn tính điểm đúng/sai, trộn câu, trộn lựa chọn từng loại và rút câu. | Kiểm tra tổng điểm. Lưu thứ tự và lựa chọn theo từng lượt để tải lại không đổi đề. |
| Giao bài | Thấy ba phạm vi công khai, theo lớp, chọn học sinh. Có giới hạn lượt bắt đầu, giờ nộp sớm nhất, chặn vào muộn, công bố đáp án ngay hoặc sau đóng đề. | Kiểm tra quyền và thời gian ở máy chủ khi bắt đầu, tiếp tục, nộp và xem kết quả. |
| [Lớp](https://iexam.vn/teacher/classes) | Có danh sách lớp, tài khoản do giáo viên tạo và yêu cầu nâng cấp khi tạo lớp. Nhập Excel, duyệt thành viên và liên kết phụ huynh do iExam công bố. | Nhập danh sách có xem trước, bỏ trùng theo định danh, dùng lời mời. Không cấp quyền hệ thống qua mã lớp. |
| Theo dõi trực tiếp | Bộ lọc đang làm, đã nộp, có vi phạm, sắp xếp và khóa đề. Trình sửa có cảnh báo, giới hạn vi phạm và tùy chọn trừ điểm. | Phân biệt mất kết nối và vi phạm. Cho rà soát, ghi lý do điều chỉnh. Khóa người mới và thu bài đang làm là hai thao tác riêng. |
| Kết quả | Có trạng thái chờ chấm, lọc theo lượt, phân tích câu, nhận xét hàng loạt, xuất PDF/Excel, chấm lại và nhật ký. | Từ câu sai nhiều đến danh sách bài liên quan. Xem trước chênh lệch điểm và lưu người duyệt khi chấm lại. |
| [Báo cáo](https://iexam.vn/teacher/reports) | Mốc 7, 30, 90 ngày, lọc lớp, hiển thị nhịp cập nhật 30 giây, số lượt, số người, điểm trung bình, tỷ lệ nộp, xu hướng tuần và so sánh lớp. | Zenox đã có phân tích theo đề. Bổ sung tổng hợp liên đề, đếm người riêng với lượt làm. |
| [Bài giảng](https://iexam.vn/teacher/lessons) | Giao diện mô tả video YouTube theo mốc, đề luyện cuối bài, dùng cho nhiều lớp. Tạo mới bị giới hạn. | Liên kết bài giảng với câu sai và chuyên đề cần ôn. |
| [Trộn đề](https://iexam.vn/teacher/shuffle) | Chọn DOCX hoặc đề có sẵn, có mẫu tải về. Xuất nhiều mã kèm đáp án theo giới thiệu công khai. | Mỗi mã in có bảng ánh xạ câu và đáp án. Không ghi đè đề nguồn. |

## Lộ trình và tiêu chí nghiệm thu

### P0 · Vào thi và giao bài

1. **Vào thi khi chưa đăng nhập.** Từ trang đăng nhập nhập mã hoặc dán link. Mã sai giữ nguyên ô nhập. Đề riêng tư yêu cầu đúng thành viên. PIN sai không trả câu hỏi. Liên kết cũ vẫn dùng được.
2. **Một đề, nhiều lần giao.** Giáo viên chọn lớp hoặc cá nhân, lịch, số lượt và thời điểm trả đáp án. Một đề giao cho hai lớp có hạn khác nhau. Sửa đề gốc không đổi đáp án của lần đã giao. Không cấp thêm vai trò hệ thống.
3. **Đề cần làm.** Hiện sắp mở, có thể làm, đang làm, đã nộp và quá hạn. Học sinh chỉ thấy việc được giao. Tải lại hoặc nối mạng tiếp tục đúng lượt và giữ giờ hết hạn.
4. **Kết quả chính xác.** Lớp 30 người, 20 người nộp, 5 người trong số đó làm lại một lần thì báo 25 lượt, 20 người và 66,7% hoàn thành. Nếu không có người được giao thì hiện dấu gạch ngang.

### P1 · Theo dõi và chữa bài

- Tách phiên làm khỏi bài đã nộp. Máy chủ ghi nhận thời gian bắt đầu, lần đồng bộ gần nhất và trạng thái. Gửi lại cùng lượt không tạo hai bài.
- Giáo viên lọc học sinh chưa nộp, theo dõi tiến độ và mở bài từ phân tích câu. Chỉ lấy dữ liệu lớp được phụ trách.
- Chấm tự luận theo từng tiêu chí. Chấm lại cần xem trước, xác nhận, lưu điểm trước/sau và lý do. Không hiện đáp án ở lịch sử, PDF hoặc trang kết quả trước mốc công bố.
- Khôi phục đề đã xóa cùng quan hệ với các bài cũ. Kiểm thử trường hợp hai giáo viên trùng tên đề.

### P2 · Tái sử dụng học liệu

- Ngân hàng câu có phiên bản, lọc theo dạng và độ khó, báo thiếu câu theo ô ma trận. Xuất đề giấy kèm đáp án khớp từng mã.
- Video theo mốc, phòng luyện tập trực tiếp và liên kết phụ huynh có thể thu hồi. Mỗi liên kết chỉ hiển thị dữ liệu của một học sinh.
- AI chỉ gợi ý đề hoặc điểm tự luận, giáo viên kiểm tra trước khi phát hành.

## Điểm nối vào mã nguồn Zenox

Đây là thiết kế đề xuất cho Zenox. Mô hình Prisma hiện có User, Exam và Submission. Bổ sung từng bước để đề cũ tiếp tục hoạt động.

| Thành phần đề xuất | Trách nhiệm | Điểm tích hợp |
|---|---|---|
| Classroom, Membership | Chủ lớp, thành viên, lời mời và duyệt | prisma/schema.prisma, trang lớp mới |
| ExamVersion, Assignment, Recipient | Bản đề, chính sách giao và danh sách người nhận tại thời điểm giao | src/app/teacher/exams, src/app/page.tsx |
| Attempt | Mốc giờ máy chủ, bản nháp, thứ tự trộn và khóa chống nộp trùng | src/app/exam/[id], src/app/api/submissions |
| GradeRevision | Lưu các lần điều chỉnh điểm | src/app/teacher/submissions/[id] |

Khi triển khai, ưu tiên thêm bảng và quan hệ tùy chọn. Đối chiếu số đề, số bài và điểm trước và sau chuyển đổi. Chưa có căn cứ để mô tả giao thức cập nhật trực tiếp, thuật toán AI hay cấu trúc dữ liệu nội bộ của iExam.
