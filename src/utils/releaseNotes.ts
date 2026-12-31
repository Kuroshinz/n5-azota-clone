// Public, chronological release history. Append a new record at the top of
// each verified production release; never include internal or account data.
export type ReleaseNote = {id:string;date:string;title:string;summary:string;changes:readonly string[]};

export const releaseNotes: readonly ReleaseNote[] = [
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
