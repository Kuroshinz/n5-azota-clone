import {csvDocument} from '../../src/utils/submissionAnalysis';
export type GradeStatus='submitted'|'cancelled'|'revoked'|'expired'|'in_progress'|'not_open'|'closed'|'available';
export const gradeStatusLabel:Record<GradeStatus,string>={
  submitted:'Đã nộp',cancelled:'Bài giao đã hủy',revoked:'Đã thu hồi',expired:'Hết hạn lượt thi',
  in_progress:'Đang làm / chưa nộp',not_open:'Chưa mở bài',closed:'Hết hạn giao đề',available:'Chưa bắt đầu',
};
export type GradeExportRow={
  user_id:string;attempt_id:string|null;full_name:string;status:GradeStatus;
  started_at:string|null;deadline:string|null;submitted_at:string|null;score:number|null;total_score:number|null;
  revoked_at:string|null;makeup_closes_at:string|null;extended_minutes:number|null;
};
const stamp=(value:string|null)=>{
  const date=value?new Date(value):null;
  return date&&Number.isFinite(date.getTime())?date.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
};
export function classroomGradeCsv(assignment:{id:string;version:string;title:string;class_name:string},rows:GradeExportRow[]){
  return csvDocument([
    ['STT','Lớp','Đề đã giao','Mã bài giao','Phiên bản đề đã giao','Mã học sinh','Họ tên','Mã lượt thi','Trạng thái','Điểm gốc','Thang điểm','Điểm quy 10','Bắt đầu (giờ VN)','Hạn lượt (giờ VN)','Nộp bài (giờ VN)','Thu hồi (giờ VN)','Gia hạn (phút)','Hạn làm bù (giờ VN)'],
    ...rows.map((r,i)=>{
      const hasGrade=r.status==='submitted'&&r.submitted_at!==null&&typeof r.score==='number'&&typeof r.total_score==='number';
      const scale=hasGrade&&Number.isFinite(r.score)&&Number.isFinite(r.total_score)&&r.total_score!>0&&r.score!>=0&&r.score!<=r.total_score!
        ?Number((10*r.score!/r.total_score!).toFixed(2)):'';
      return [i+1,assignment.class_name,assignment.title,assignment.id,assignment.version,r.user_id,r.full_name,r.attempt_id??'',gradeStatusLabel[r.status]??'Chưa xác định',
        hasGrade?r.score!:'',hasGrade?r.total_score!:'',scale,stamp(r.started_at),stamp(r.deadline),stamp(r.submitted_at),stamp(r.revoked_at),r.extended_minutes??'',stamp(r.makeup_closes_at)];
    }),
  ]);
}
