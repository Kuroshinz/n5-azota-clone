export const guideTopics = {
  account: {
    id:'bat-dau', title:'Đăng ký và chọn vai trò', audience:'common',
    tip:'Đăng ký một tài khoản và chọn đúng Giáo viên hoặc Học sinh. Vai trò được lưu cố định theo tài khoản.',
    steps:['Chọn Giáo viên nếu bạn cần tạo đề, quản lý lớp và xem kết quả học sinh. Chọn Học sinh nếu bạn muốn tham gia lớp và làm bài.','Đăng nhập bằng số điện thoại hoặc email và mật khẩu. Nếu chưa chọn vai trò, hãy xác nhận vai trò trong Lớp học.','Giữ kín mật khẩu và mã khôi phục tài khoản. Dùng Quên mật khẩu nếu không còn nhớ thông tin đăng nhập.']
  },
  teacher: {
    id:'giao-vien', title:'Bắt đầu giảng dạy', audience:'teacher',
    tip:'Tạo đề đầu tiên trong Tạo đề mới, sau đó tạo lớp hoặc chọn lớp đã có để giao bài. Tổng quan giúp theo dõi bài nộp và yêu cầu chờ duyệt.',
    steps:['Mở Tạo đề mới để nhập nội dung từ tệp hoặc soạn trực tiếp.','Vào Lớp học, tạo lớp và chia sẻ mã tham gia cho học sinh. Duyệt yêu cầu của đúng thành viên.','Giao đề cho lớp, rồi theo dõi bài nộp và sổ điểm.'],
    action:{href:'/teacher/create',label:'Tạo đề mới'}
  },
  author: {
    id:'tao-de', title:'Tạo đề từ tệp hoặc văn bản', audience:'teacher',
    tip:'Ưu tiên Word (.docx) cho đề có công thức, bảng và hình. Kiểm tra câu hỏi, đáp án, điểm và hình ảnh trước khi xuất bản.',
    steps:['Chọn Nhập tệp để tải Word (.docx), PDF (.pdf), Markdown (.md) hoặc Text (.txt). Có thể dán nội dung ở Soạn thảo & Chỉnh sửa.','Với PDF chứa nhiều đề, chỉ định phạm vi trang cần nhập. PDF scan có thể không trích xuất đủ chữ hoặc công thức.','Đối chiếu bản gốc với câu hỏi đã tách. Kiểm tra công thức, hình, từng phương án, đáp án đúng và các câu báo lỗi. Sửa ngay ở phần rà soát.','Đặt tên đề, thời gian, điểm và chế độ công khai/riêng tư. Chỉ bật giám sát chống gian lận khi thực sự tổ chức thi có giám sát. Cuối cùng lưu hoặc xuất bản.'],
    action:{href:'/teacher/create',label:'Mở trang tạo đề'}
  },
  format: {
    id:'dinh-dang-word', title:'Định dạng Word, Markdown và công thức', audience:'teacher',
    tip:'Đánh số Câu, đặt mỗi phương án trên dòng riêng và đánh dấu đáp án. Công thức đặt giữa hai dấu $ để dễ nhận diện.',
    steps:['Dùng Câu 1:, Câu 2:… Mỗi phương án A., B., C., D. nằm trên một dòng. Trong Word, có thể gạch chân nhãn phương án đúng. Với văn bản, dùng *A. hoặc ghi Đáp án: A bên dưới.','Đúng/Sai dùng các ý a), b), c), d) và ghi Đáp án: a) Đ, b) S, c) Đ, d) S. Trả lời ngắn dùng Đáp số: ... hoặc Đáp án: ...','Công thức Markdown dùng cú pháp LaTeX giữa hai dấu $. Với Word, ưu tiên công thức và hình ảnh gốc trong tài liệu; kiểm tra chúng trong phần xem trước.','Nếu đề không tách được ảnh, dùng công cụ thêm ảnh ở câu hỏi. Không xuất bản khi còn đáp án hoặc công thức sai. Có thể thêm Hướng dẫn giải: sau đáp án.']
  },
  library:{
    id:'kho-de',title:'Quản lý kho đề',audience:'teacher',
    tip:'Dùng Kho đề để tìm, chỉnh sửa, chia sẻ mã và giao đề. Khi sửa đề đã có bài nộp, lượt mới dùng phiên bản mới còn điểm cũ được giữ.',
    steps:['Tìm theo tên hoặc mã đề; kiểm tra trạng thái mở và chế độ chia sẻ. Mã đề dùng để vào thi riêng, khác với mã tham gia lớp.','Chọn Sửa để cập nhật câu hỏi hoặc đáp án; các bài nộp trước đó giữ phiên bản và điểm cũ.','Khi giao một đề cho lớp, hệ thống tạo bản bài giao độc lập. Nếu xóa đề nguồn, bài giao Classroom và điểm của lớp vẫn được giữ. Kiểm tra kỹ trước khi xóa đề và lịch sử thi riêng.'],
    action:{href:'/teacher/exams',label:'Mở kho đề'}
  },
  classroomTeacher:{
    id:'giao-bai',title:'Tạo lớp và giao bài',audience:'teacher',
    tip:'Tạo lớp → chia sẻ mã tham gia → duyệt học sinh → chọn đề trong kho → đặt thời gian và số lượt → giao bài.',
    steps:['Trong Lớp học, nhập tên lớp và bấm Tạo lớp. Chọn lớp cần quản lý, tạo hoặc sao chép mã tham gia trong Mời học sinh.','Duyệt yêu cầu tham gia. Học sinh phải là thành viên đã được duyệt mới nhận và làm được bài giao.','Ở Giao đề cho lớp, chọn đúng lớp và đề nguồn. Đặt giờ mở, hạn nộp, thời lượng, số lượt làm (có giới hạn hoặc không giới hạn), và các tùy chọn đảo câu/đáp án.','Kiểm tra đề và số thành viên trước khi giao. Xem Bài đã giao và sổ điểm để theo dõi; học sinh sẽ thấy đề trong mục Bài được giao.'],
    action:{href:'/classroom',label:'Mở lớp học'}
  },
  quick:{
    id:'ma-de',title:'Vào thi bằng mã đề',audience:'common',
    tip:'Nhập mã đề gồm 8 ký tự (ví dụ K7XM-RT8P) hoặc dán liên kết đề. Nếu chưa đăng nhập, mã sẽ được giữ để mở đúng đề sau đăng nhập.',
    steps:['Mở Vào thi bằng mã trên trang đăng nhập hoặc dùng ô nhập mã ở Trang chủ. Nhập mã đề được chia sẻ hoặc liên kết.','Đăng nhập hoặc tạo tài khoản nếu được yêu cầu. Nếu có mã PIN, nhập đúng mã giáo viên gửi.','Nếu không tìm được mã, kiểm tra lại mã hoặc liên hệ người giao đề. Mã lớp dùng ở Lớp học, không nhập ở ô mã đề.']
  },
  classroomStudent:{
    id:'tham-gia-lop',title:'Tham gia lớp và nhận bài',audience:'student',
    tip:'Nhập mã tham gia ở Lớp của tôi và chờ giáo viên duyệt. Sau khi được duyệt, bài giáo viên giao sẽ hiện ở mục Bài được giao.',
    steps:['Vào Lớp của tôi, nhập mã lớp giáo viên gửi và bấm Gửi yêu cầu tham gia.','Chờ giáo viên duyệt yêu cầu. Nếu đang chờ hoặc đã bị từ chối, bạn chưa thể nhận bài của lớp đó.','Mở Bài được giao; chọn đề đang mở. Kiểm tra thời gian và số lượt còn lại. Nếu đề chưa mở hoặc đã hết hạn, hãy hỏi giáo viên.','Mở phòng làm bài riêng, đọc thông tin và bấm Bắt đầu làm bài khi sẵn sàng. Nộp và xác nhận kết quả; nếu được phép làm lại, chọn lượt mới theo giới hạn giáo viên đặt.'],
    action:{href:'/classroom#classroom-join',label:'Tham gia lớp'}
  },
  attempt:{
    id:'lam-bai',title:'Làm bài và kiểm tra kết quả',audience:'student',
    tip:'Kiểm tra chế độ thi, thời gian và số câu trước khi bắt đầu. Khi nộp, chờ máy chủ xác nhận để tránh mất bài hoặc nộp trùng.',
    steps:['Tự luyện cho phép chuyển tab và tra cứu tài liệu. Với đề giám sát, đọc quy chế và chỉ bắt đầu khi đã sẵn sàng vào chế độ toàn màn hình.','Làm bài trong cùng một tab. Nếu tải lại, quay lại với đúng tài khoản và thông tin ban đầu. Đồng hồ vẫn chạy với lượt có thời gian.','Khi mất kết nối, giữ tab và bản nháp nếu có thể. Thử nộp lại khi có mạng; kiểm tra mã xác nhận bài đã nộp nếu hệ thống chưa hiện kết quả.','Xem lịch sử làm bài hoặc kết quả bài giao trong Lớp học. Việc xem đáp án và làm lại phụ thuộc cài đặt của giáo viên.']
  },
  moderation:{
    id:'quan-tri',title:'Quản trị và xử lý vi phạm',audience:'admin',
    tip:'Tìm bài nộp hoặc người dùng trước khi khóa tài khoản. IP có thể được dùng chung; chỉ chặn khi đã xác minh và có lý do rõ ràng.',
    steps:['Vào Quản trị → Người dùng để tìm tài khoản. Kiểm tra đúng tên và thông tin trước khi dùng Khóa tài khoản.','Trong Bài nộp, mở Nhật ký IP để tra cứu lượt bắt đầu và nộp bài trong 30 ngày. IP có thể là địa chỉ chung của trường, gia đình hoặc nhà mạng.','Chọn thời hạn, nhập lý do và xác nhận. Trong Người dùng, mở Danh sách chặn và lịch sử gỡ chặn để theo dõi hoặc gỡ khóa.'],
    action:{href:'/admin',label:'Mở quản trị'}
  }
} as const;
export type GuideTopic = keyof typeof guideTopics;

// Examples use the same syntax accepted by the exam source editor.
export const guideExamSample = [
  'PHẦN I. Trắc nghiệm',
  'Câu 1: Một vật dao động với tần số $f = 2\\text{ Hz}$. Chu kì bằng bao nhiêu?',
  '*A. $0,5\\text{ s}$','B. $1\\text{ s}$','C. $2\\text{ s}$','D. $4\\text{ s}$',
  'Hướng dẫn giải: $T = \\frac{1}{f} = 0,5\\text{ s}$.','',
  'PHẦN II. Đúng/Sai',
  'Câu 2: Một dao động điều hòa có tần số 2 Hz.',
  'a) Chu kì bằng 0,5 s.','b) Chu kì bằng 2 s.','c) Vật thực hiện hai dao động mỗi giây.','d) Tần số bằng 4 Hz.',
  'Đáp án: a) Đ, b) S, c) Đ, d) S','',
  'PHẦN III. Trả lời ngắn','Câu 3: Một vật thực hiện 10 dao động trong 5 giây. Tần số bằng bao nhiêu Hz?','Đáp số: 2'
].join('\n');
