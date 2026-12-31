// Public, chronological release history. Append a new record at the top of
// each verified production release; never include internal or account data.
export type ReleaseNote = {id:string;date:string;title:string;summary:string;changes:readonly string[]};

export const releaseNotes: readonly ReleaseNote[] = [
  {id:'2026.12.31.6',date:'2026-12-31',title:'Classroom tách bài ôn tập và đề thi',summary:'Giao bài cho cả lớp theo hai chế độ riêng biệt.',changes:[
    'Ôn tập có số lượt không giới hạn cho mỗi học sinh trong thời gian bài mở; đề thi có số lượt riêng.',
    'Lọc riêng bài ôn tập và đề thi cho giáo viên và học sinh; bài ôn tập vẫn xuất hiện khi còn được làm lại.',
    'Giữ lịch sử từng lượt và theo dõi tiến độ theo từng học sinh; không thay đổi bài đã giao hay điểm cũ.'
  ]},
  {id:'2026.12.31.5',date:'2026-12-31',title:'Pet tự động đi ngay khi mở web',summary:'Sửa lỗi pet đứng im khi trình duyệt giảm chuyển động hoặc không hỗ trợ animation nâng cao.',changes:[
    'Pet tự bước đi, đổi hướng và tiếp tục tự chuyển động mà không cần bấm hay chạm.',
    'Thêm animation dự phòng và tự khôi phục vòng lặp sau khi chuyển trang, quay lại tab hoặc chuyển động bị ngắt.',
    'Trong chế độ giảm chuyển động, pet tự đi nhẹ hơn; vẫn có thể ẩn pet trên menu và không hiển thị trong phòng thi.'
  ]},
  {id:'2026.12.31.4',date:'2026-12-31',title:'Pet đi bộ và nhảy tự nhiên hơn',summary:'Pet bước trên mép cửa sổ và các bề mặt, đổi hướng, leo, nhảy và tiếp đất; lịch sử cập nhật được gom theo từng ngày.',changes:[
    'Pet nhỏ gọn hơn, đi bộ có bước chân, đổi hướng, nghỉ, leo cạnh các khung và nhảy theo cung rồi tiếp đất.',
    'Chạm vào pet để nó chạy nhanh ra xa; vẫn có thể tắt pet và không hiển thị khi làm bài thi.',
    'Gom những bản cập nhật trong cùng một ngày thành một mục duy nhất, vẫn giữ nội dung và phiên bản trước đó.'
  ]},
  {id:'2026.12.31.3',date:'2026-12-31',title:'Pet tự do, giao diện đồng bộ và lịch sử cập nhật',summary:'Pet có thể chạy và leo theo các khung trên màn hình; thanh điều hướng trên cùng được loại bỏ trong toàn bộ không gian làm việc.',changes:[
    'Pet chạy liên tục theo mép màn hình, menu và các khung nội dung; chạm hoặc đưa chuột vào để pet chạy đi.',
    'Thêm mục Cập nhật công khai và thông báo phiên bản mới trên trang chủ; có thể ẩn pet trong menu.',
    'Bỏ breadcrumb trên cùng ở các trang quản lý, sửa độ tương phản của thẻ hồ sơ trong giao diện tối và điều chỉnh hiệu ứng tuyết nhẹ.'
  ]},
  {id:'2026.12.31.2',date:'2026-12-31',title:'Trang chủ sinh động hơn',summary:'Đưa pet Zenox pixel-art và hiệu ứng nhỏ vào trang chủ.',changes:[
    'Bỏ thanh breadcrumb trùng lặp trên trang chủ.',
    'Thêm pet tương tác, họa tiết lấp lánh và hiệu ứng lời chào; hỗ trợ giảm chuyển động.'
  ]},
  {id:'2026.12.31.1',date:'2026-12-31',title:'Tốc độ mở đề và bố cục thanh bên',summary:'Giảm thao tác đọc dữ liệu không cần thiết và xử lý các mục menu bị chồng lấn.',changes:[
    'Gộp xác thực tài khoản và vai trò; giảm dữ liệu dư thừa khi tải đề.',
    'Tải bộ công thức và hình ảnh theo nhu cầu, giữ nguyên bản nháp, bảo mật và ghi IP.',
    'Sửa chữ bị đè ở menu, căn chỉnh thông tin tài khoản và dòng Dev by Zenox Development.'
  ]}
];

export const latestRelease=releaseNotes[0];
export function releaseDate(date:string){return date.split('-').reverse().join('/');}

export type ReleaseDay={date:string;releases:ReleaseNote[]};
export function groupReleaseNotes(notes:readonly ReleaseNote[]):ReleaseDay[]{
  const byDay=new Map<string,ReleaseNote[]>();
  for(const note of notes){
    const day=byDay.get(note.date);
    if(day)day.push(note);else byDay.set(note.date,[note]);
  }
  return [...byDay].sort(([a],[b])=>b.localeCompare(a)).map(([date,releases])=>({date,releases}));
}
export const releaseDays=groupReleaseNotes(releaseNotes);
