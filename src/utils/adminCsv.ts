import {csvDocument} from './submissionAnalysis';
import {examCode} from './examCode';
import {submissionCode} from './submissionCode';

type Text=string|null|undefined;
const txt=(value:Text)=>value??'';
const phone=(value:Text)=>/^0\d+$/.test(txt(value))?"'"+value:txt(value);
const number=(value:number|null|undefined)=>typeof value==='number'&&Number.isFinite(value)?value:'';
const stamp=(value:Text)=>{
  const date=new Date(value??'');
  return Number.isFinite(date.getTime())?date.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
};
type AdminExamRow={id:string;title?:Text;author?:{fullName?:Text;phone?:Text}|null;totalQuestions?:number;durationMinutes?:number;isPublic?:boolean;_count?:{submissions?:number};createdAt?:Text};
type AdminUserRow={id:string;fullName?:Text;phone?:Text;email?:Text;role?:string;_count?:{exams?:number};createdAt?:Text};
type AdminSubmissionRow={id:string;studentName?:Text;studentPhone?:Text;examTitle?:Text;score?:number;totalScore?:number;proctoringReport?:{outScreenCount?:number;fullscreenExitCount?:number;telemetryIncomplete?:boolean};hasViolation?:boolean;submittedAt?:Text};

// All text reaches the same formula-neutralizing, quote-safe CSV encoder as teacher exports.
export function adminExamCsv(rows:AdminExamRow[]){
  return csvDocument([
    ['Mã đề thi','Tiêu đề đề thi','Tác giả','Số điện thoại','Số câu hỏi','Thời gian (phút)','Trạng thái','Số lượt nộp','Ngày tạo (giờ VN)'],
    ...rows.map(e=>[examCode(e.id),txt(e.title),e.author?.fullName||'Ẩn danh',phone(e.author?.phone),number(e.totalQuestions),
      number(e.durationMinutes),e.isPublic?'Công khai':'Riêng tư',number(e._count?.submissions??0),stamp(e.createdAt)]),
  ]);
}
export function adminUserCsv(rows:AdminUserRow[]){
  return csvDocument([
    ['Mã người dùng','Họ và tên','Số điện thoại','Email','Vai trò','Số đề đã tạo','Ngày đăng ký (giờ VN)'],
    ...rows.map(u=>[u.id,txt(u.fullName),phone(u.phone),txt(u.email),u.role==='ADMIN'?'Quản trị viên':u.role==='OWNER'?'Chủ sở hữu':'Tài khoản thường',number(u._count?.exams??0),stamp(u.createdAt)]),
  ]);
}
export function adminSubmissionCsv(rows:AdminSubmissionRow[]){
  return csvDocument([
    ['Mã bài thi','Tên học sinh','Số điện thoại','Tên đề thi','Điểm số','Thang điểm','Rời màn hình (lần)','Thoát Fullscreen (lần)','Cảnh báo giám sát','Thời gian nộp (giờ VN)'],
    ...rows.map(s=>[submissionCode(s.id),txt(s.studentName),phone(s.studentPhone),txt(s.examTitle),number(s.score),number(s.totalScore),
      number(s.proctoringReport?.outScreenCount??0),number(s.proctoringReport?.fullscreenExitCount??0),
      s.proctoringReport?.telemetryIncomplete?'Thiếu nhật ký':s.hasViolation?'Có cảnh báo':'Không có cảnh báo',stamp(s.submittedAt)]),
  ]);
}
