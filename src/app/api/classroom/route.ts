import {recordExamIp} from '@/server/examIp';
import {CLASSROOM_MAX_ANSWERS,classroomAnswerTooLong} from '@/classroom/answerLimits';
import {validAttemptLimit} from '@/classroom/attemptPolicy';
import {classroomAssignmentErrors,validClassroomDuration} from '@/classroom/assignmentContract';
import {validAssignmentRevision} from '@/classroom/assignmentIntent';
import { NextRequest,NextResponse } from 'next/server';
import { getAuthUser } from '@/server/authService';
import { InvalidExamScore } from '@/server/submissionScore';
import { authErrorResponse } from '@/server/authErrors';
import {classroomSchemaReady} from '@/classroom/readiness';
import { ClassroomService } from '@/classroom/service';
import { examScheduleError } from '@/utils/examSettings';
import type { StudentAnswerValue } from '@/types/exam';

export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128;
const joinCode=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const answerSet=(v:unknown):v is Record<number,StudentAnswerValue>=>{
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>CLASSROOM_MAX_ANSWERS)return false;
  return Object.entries(v).every(([key,value])=>/^[1-9]\d{0,8}$/.test(key)&&(
    (typeof value==='string'&&!classroomAnswerTooLong(value))||
    (!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([k,v])=>['a','b','c','d'].includes(k)&&typeof v==='boolean'))
  ));
};
const failure=(error:unknown)=>{
  const auth=authErrorResponse(error);if(auth)return auth;
  const code=error instanceof InvalidExamScore?'INVALID_ASSIGNMENT_SCORE':error instanceof Error?error.message:'';
  const known:Record<string,[number,string]>={
    CLASSROOM_ROLE_REQUIRED:[403,'Hãy chọn vai trò Classroom trước khi tiếp tục.'],
    CLASSROOM_ROLE_DENIED:[403,'Vai trò Classroom của bạn không được phép thực hiện thao tác này.'],
    CLASSROOM_ROLE_FIXED:[409,'Vai trò Classroom đã được xác nhận và không thể tự thay đổi.'],
    CLASS_ACCESS_DENIED:[403,'Bạn không quản lý lớp này.'],
    EXAM_ACCESS_DENIED:[403,'Bạn không sở hữu đề này.'],
    ASSIGNMENT_ACCESS_DENIED:[403,'Bạn không được giao bài hoặc lượt thi này.'],
    CLASS_JOIN_DENIED:[403,'Bạn không có quyền xử lý yêu cầu này.'],
    CLASS_CREATION_REQUEST_CHANGED:[409,'Yêu cầu tạo lớp đã được dùng với tên khác. Hãy kiểm tra danh sách lớp trước khi tạo mới.'],
    CLASS_JOIN_DECIDED:[409,'Yêu cầu đã được xử lý. Hãy tải lại danh sách.'],
    CLASS_MEMBERSHIP_CHANGED:[409,'Tư cách thành viên đã thay đổi. Hãy kiểm tra danh sách lớp trước khi thao tác lại.'],
    CLASS_JOIN_CODE_CHANGED:[409,'Mã tham gia đã đổi ở phiên khác. Hãy kiểm tra mã mới trước khi thực hiện lại.'],
    CLASS_JOIN_LIMIT:[429,'Đã đạt giới hạn yêu cầu tham gia. Hãy thử lại sau.'],
    ASSIGNMENT_SOURCE_CHANGED:[409,'Đề nguồn đã thay đổi. Hãy kiểm tra phiên bản mới trước khi giao đề.'],
    ASSIGNMENT_ROSTER_CHANGED:[409,'Danh sách học sinh đã thay đổi. Hãy kiểm tra danh sách mới trước khi giao đề.'],
    ASSIGNMENT_CONFIRMATION_REQUIRED:[409,'Không tìm thấy bài giao của yêu cầu cũ. Hãy kiểm tra lại đề và danh sách lớp trước khi giao mới.'],
    ASSIGNMENT_REQUEST_CHANGED:[409,'Yêu cầu giao đề này đã được dùng cho thông tin khác. Hãy kiểm tra bài giao trước khi tạo yêu cầu mới.'],
    EMPTY_ASSIGNMENT_ROSTER:[409,'Lớp chưa có học sinh đang hoạt động. Hãy thêm học sinh trước khi giao đề.'],
    INVALID_ASSIGNMENT_SCORE:[409,'Cấu hình điểm của bài giao không hợp lệ. Chưa ghi điểm; hãy tải bản nháp và liên hệ giáo viên.'],
    INVALID_ASSIGNMENT_ANSWERS:[400,'Câu trả lời không khớp phiên bản đề đã giao; chưa lưu điểm. Bản nháp vẫn được giữ.'],
    INVALID_CLASSROOM_SETTINGS:[409,classroomAssignmentErrors.INVALID_CLASSROOM_SETTINGS],
    CLASSROOM_PROCTORING_UNSUPPORTED:[409,classroomAssignmentErrors.CLASSROOM_PROCTORING_UNSUPPORTED],
    CLASSROOM_SHUFFLE_UNSUPPORTED:[409,'Bài giao lớp chưa hỗ trợ đảo câu hoặc đảo phương án. Hãy chọn đề giữ nguyên thứ tự.'],
    CLASSROOM_AUDIO_UNSUPPORTED:[409,classroomAssignmentErrors.CLASSROOM_AUDIO_UNSUPPORTED],
    CLASSROOM_QUESTION_LIMIT:[409,classroomAssignmentErrors.CLASSROOM_QUESTION_LIMIT],
    INVALID_EXAM:[409,classroomAssignmentErrors.INVALID_EXAM],
    ASSIGNMENT_REVIEW_DENIED:[403,'Bạn chưa nộp bài này hoặc đề không cho xem đáp án.'],
    ASSIGNMENT_REVIEW_UNAVAILABLE:[503,'Chưa thể xác minh dữ liệu bài đã nộp; điểm lưu vẫn được giữ.'],
    ASSIGNMENT_CLOSED:[409,'Bài giao chưa mở hoặc đã hết hạn.'],
    ASSIGNMENT_REVOKED:[409,'Bài giao của bạn đã được thu hồi. Bản nháp chưa bị xóa.'],
    ASSIGNMENT_CANCELLED:[409,'Bài giao đã được hủy. Bản nháp và bài đã nộp vẫn được giữ.'],
    MAKEUP_ALREADY_GRANTED:[409,'Học sinh đã được cấp một cửa sổ làm bù.'],
    MAKEUP_ATTEMPT_EXISTS:[409,'Học sinh đã có lượt thi. Hãy dùng gia hạn nếu đủ điều kiện.'],
    MAKEUP_WINDOW_INVALID:[409,'Chỉ cấp làm bù sau hạn giao và trong vòng 7 ngày.'],
    EXTENSION_ALREADY_GRANTED:[409,'Lượt thi này đã được gia hạn một lần.'],
    ATTEMPT_ALREADY_SUBMITTED:[409,'Bài đã nộp không thể gia hạn hoặc thu hồi.'],
    EXTENSION_WINDOW_CLOSED:[409,'Đã quá 7 ngày kể từ hạn giao đề.'],
    INVALID_EXTENSION:[400,'Thời gian gia hạn phải từ 5 đến 120 phút.'],
    ATTEMPT_LIMIT_REACHED:[409,'Bạn đã dùng hết số lượt làm bài.'],
    RETAKE_DENIED:[409,'Chỉ làm lại khi lượt trước đã nộp hoặc hết giờ, còn lượt và bài giao vẫn mở.'],
    RETAKE_STALE:[409,'Đã có lượt mới hơn. Hãy làm mới danh sách.'],
    ASSIGNMENT_EXPIRED:[409,'Lượt thi đã hết hạn. Bản nháp chưa bị xóa.'],
  };
  const message=known[code];return message?reply({success:false,code,error:message[1]},message[0]):reply({success:false,error:'Chưa thể xác nhận thao tác. Hãy thử lại.'},503);
};
async function run(req:NextRequest,action:(service:ClassroomService,actorId:string)=>Promise<NextResponse>){
  try{
    const actor=await getAuthUser(req,{rejectInvalid:true});
    if(!actor)return reply({success:false,error:'Vui lòng đăng nhập.'},401);
    if(!await classroomSchemaReady())return reply({success:false,code:'CLASSROOM_SETUP_PENDING',error:'Classroom đang được thiết lập. Vui lòng quay lại sau.'},503);
    return await action(new ClassroomService(actor),actor.userId);
  }catch(error){return failure(error);}
}
export async function GET(req:NextRequest){
  return run(req,async(service,actorId)=>req.nextUrl.searchParams.get('roleOnly')==='1'?reply({success:true,actorId,role:await service.role(actorId)}):reply({success:true,actorId,...await service.workspace(actorId)}));
}
export async function POST(req:NextRequest){
  return run(req,async(service,actorId)=>{
    const body=await req.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body))return reply({success:false,error:'Dữ liệu không hợp lệ.'},400);
    const bad=()=>reply({success:false,error:'Thông tin thao tác không hợp lệ.'},400);
    if(body.expectedActorId!==undefined&&body.expectedActorId!==actorId)return reply({success:false,code:'ATTEMPT_IDENTITY_CHANGED',error:'Phiên đăng nhập đã thay đổi. Hãy tải lại và dùng đúng tài khoản.'},409);
    switch(body.action){
      case 'set_role':
        if(body.role!=='teacher'&&body.role!=='student')return bad();
        return reply({success:true,role:await service.setRole(actorId,body.role)});
      case 'create_class':{
        if(typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>120||(body.requestId!==undefined&&!joinCode(body.requestId)))return bad();
        const name=body.name.trim(),requestId=body.requestId?.toLowerCase(),classId=await service.createClass(actorId,name,requestId);
        return reply({success:true,id:classId,...requestId?{receipt:{actorId,requestId,name}}:{}});
      }
      case 'request_join':
        if(!joinCode(body.joinCode))return bad();
        return reply({success:true,requestId:await service.requestJoin(actorId,body.joinCode.toLowerCase())});
      case 'rotate_join_code':
      case 'disable_join_code':
        if(!id(body.classId)||(body.expectedCode!==null&&!joinCode(body.expectedCode)))return bad();
        return reply({success:true,joinCode:await service.changeJoinCode(actorId,body.classId,body.expectedCode?.toLowerCase()??null,body.action==='rotate_join_code')});
      case 'approve_join':
      case 'reject_join':
      case 'withdraw_join':
        if(!id(body.requestId))return bad();
        await service.decideJoin(actorId,body.requestId,body.action==='approve_join'?'approved':body.action==='reject_join'?'rejected':'withdrawn');
        return reply({success:true});
      case 'leave_class':
        if(!id(body.classId)||(body.expectedApprovalId!==null&&!id(body.expectedApprovalId)))return bad();
        await service.leaveClass(actorId,body.classId,body.expectedApprovalId);
        return reply({success:true});
      case 'remove_member':
        if(!id(body.classId)||!id(body.studentId)||(body.expectedApprovalId!==undefined&&body.expectedApprovalId!==null&&!id(body.expectedApprovalId)))return bad();
        await service.removeMember(actorId,body.classId,body.studentId,body.expectedApprovalId);return reply({success:true});
      case 'assign': {
        if(!id(body.classId)||!id(body.examId)||typeof body.opensAt!=='string'||typeof body.closesAt!=='string'||
          !body.opensAt||!body.closesAt||examScheduleError({startTime:body.opensAt,endTime:body.closesAt})||
          (body.requestId!==undefined&&!joinCode(body.requestId))||
          (body.attemptLimit!==undefined&&!validAttemptLimit(body.attemptLimit))||
          (body.durationMinutes!==undefined&&!validClassroomDuration(body.durationMinutes))||
          (body.recoverOnly!==undefined&&(body.recoverOnly!==true||!joinCode(body.requestId)))||
          ((body.sourceRevision!==undefined||body.rosterRevision!==undefined)&&(!validAssignmentRevision(body.sourceRevision)||!validAssignmentRevision(body.rosterRevision))))
          return reply({success:false,code:'INVALID_ASSIGNMENT_REQUEST',error:'Thông tin giao đề không hợp lệ.'},400);
        const opens=new Date(body.opensAt),closes=new Date(body.closesAt);
        const assignmentId=await service.assign(actorId,body.classId,body.examId,opens,closes,body.requestId,
          body.sourceRevision===undefined?undefined:{sourceRevision:body.sourceRevision,rosterRevision:body.rosterRevision},body.recoverOnly===true,body.attemptLimit,body.durationMinutes);
        // The service has committed a new row or confirmed the exact stored
        // owner, class, source and schedule of the prior idempotent request.
        return reply({success:true,id:assignmentId,...body.requestId===undefined?{}:{receipt:{actorId,requestId:body.requestId.toLowerCase(),classId:body.classId,examId:body.examId,opensAt:opens.toISOString(),closesAt:closes.toISOString(),...body.attemptLimit!==undefined?{attemptLimit:body.attemptLimit}:{},...body.durationMinutes!==undefined?{durationMinutes:body.durationMinutes}:{}}}});
      }
      case 'cancel_assignment':
        if(!id(body.assignmentId))return bad();
        await service.cancel(actorId,body.assignmentId);return reply({success:true,receipt:{actorId,action:body.action,assignmentId:body.assignmentId}});
      case 'revoke_student':
        if(!id(body.assignmentId)||!id(body.studentId))return bad();
        return reply({success:true,revokedAt:await service.revokeStudent(actorId,body.assignmentId,body.studentId),receipt:{actorId,action:body.action,assignmentId:body.assignmentId,studentId:body.studentId}});
      case 'grant_makeup':
        if(!id(body.assignmentId)||!id(body.studentId)||!Number.isInteger(body.minutes)||body.minutes<5||body.minutes>120)return bad();
        return reply({success:true,closesAt:await service.grantMakeup(actorId,body.assignmentId,body.studentId,body.minutes),receipt:{actorId,action:body.action,assignmentId:body.assignmentId,studentId:body.studentId,minutes:body.minutes}});
      case 'extend_attempt':
        if(!id(body.assignmentId)||!id(body.attemptId)||!Number.isInteger(body.minutes)||body.minutes<5||body.minutes>120)return bad();
        return reply({success:true,deadline:await service.extend(actorId,body.assignmentId,body.attemptId,body.minutes),receipt:{actorId,action:body.action,assignmentId:body.assignmentId,attemptId:body.attemptId,minutes:body.minutes}});
      case 'review':
        if(!id(body.assignmentId))return bad();
        return reply({success:true,review:{actorId,...await service.review(actorId,body.assignmentId)}});
      case 'gradebook':
        if(!id(body.assignmentId))return bad();
        return reply({success:true,actorId,assignmentId:body.assignmentId,rows:await service.gradebook(actorId,body.assignmentId)});
      case 'history':{
        if(!id(body.assignmentId)||!id(body.studentId)||(body.before!==undefined&&(!Number.isInteger(body.before)||body.before<1||body.before>2147483647)))return bad();
        return reply({success:true,actorId,assignmentId:body.assignmentId,studentId:body.studentId,...await service.history(actorId,body.assignmentId,body.studentId,body.before)});
      }
      case 'start':
        if(!id(body.assignmentId)||(body.retakeFrom!==undefined&&!joinCode(body.retakeFrom)))return bad();
        const started=await service.start(actorId,body.assignmentId,body.retakeFrom);
        if(!started.submitted)await recordExamIp(req,actorId,'class_start',started.id,body.assignmentId);
        return reply({success:true,attempt:started});
      case 'submit':
        if(!id(body.attemptId)||!answerSet(body.answers))return bad();
        const {alreadySubmitted,receipt,...result}=await service.submit(actorId,body.attemptId,body.answers);
        if(!alreadySubmitted)await recordExamIp(req,actorId,'class_submit',body.attemptId,null);
        return reply({success:true,alreadySubmitted,receipt,result});
      default:return bad();
    }
  });
}
