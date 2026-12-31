import {recordExamIp} from '@/server/examIp';
import {studentExamSettings} from '@/server/studentPaper';
import {validAttemptPolicy} from '@/utils/attemptLease';
import {validAttemptQuestionIds} from '@/utils/examPaperRead';
import {withExamRead} from '@/server/examReadSnapshot';
import { validAttemptId } from '@/server/submissionPayload';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';
import { examService } from '@/server/examService';
import { admits } from '@/server/examPin';
import { examVersion } from '@/server/examVersion';
import { ExamScheduleConflict, issueAttempt, expectedAttemptIdentityMatches, attemptIdentityChanged } from '@/server/examAttempt';

export async function POST(req:NextRequest,{params}:{params:{id:string}}) {
  const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
  try {
    const identity=await getAuthUser(req,{rejectInvalid:true});
    if(!identity)return reply({success:false,error:'Vui lòng đăng nhập để làm bài.'},401);
    const body=await req.json().catch(()=>null);
    if(!body||!validAttemptId(body.attemptId)||typeof body.examVersion!=='string'||! /^[a-f0-9]{64}$/.test(body.examVersion))return reply({success:false,error:'Lượt thi không hợp lệ.'},400);
    
    const response=await withExamRead(identity,async(tx,viewer)=>{
      const exam=await examService.getExam(params.id,tx,false);
      if(!exam)return reply({success:false,error:'Không tìm thấy đề thi.'},404);
      if(!expectedAttemptIdentityMatches(body.expectedUserId,viewer?.userId??null))return reply({success:false,code:'ATTEMPT_IDENTITY_CHANGED',error:attemptIdentityChanged},409);
      const manager=viewer&&(viewer.userId===exam.authorId||isAdminOrOwner(viewer));
      if(!manager&&(exam.isPublic===false||(exam.settings?.password&&!await admits(exam.id,body.ticket,tx))))return reply({success:false,error:'Vui lòng xác thực lại quyền vào thi.'},403);
      if(body.examVersion!==examVersion(exam))return reply({success:false,code:'EXAM_VERSION_CHANGED',error:'Phiên bản đề đã thay đổi. Hãy tải lại trước khi làm bài.'},409);
      if(!validAttemptQuestionIds(exam.questions))return reply({success:false,code:'INVALID_EXAM_QUESTION_IDS',error:'Đề có mã câu hỏi không hợp lệ hoặc trùng lặp. Hãy liên hệ giáo viên.'},409);
      const binding={examId:exam.id,attemptId:body.attemptId,userId:viewer?.userId??null,examVersion:body.examVersion};
      const settings=studentExamSettings(exam.settings);
      const policy={durationMinutes:exam.durationMinutes,shuffleQuestions:settings.shuffleQuestions,shuffleOptions:settings.shuffleOptions,enableProctoring:settings.enableProctoring,maxViolations:settings.maxViolations};
      if(!validAttemptPolicy(policy))return reply({success:false,error:'Cấu hình lượt thi không hợp lệ. Hãy liên hệ giáo viên.'},409);
      const lease=issueAttempt(binding,exam.settings,exam.durationMinutes);
      return reply({success:true,...binding,...lease,policy});
    });
    if(response.ok)await recordExamIp(req,identity.userId,'exam_start',body.attemptId,params.id);
    return response;
  } catch(error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof ExamScheduleConflict)return reply({success:false,code:error.code,error:error.message},409);
    return reply({success:false,error:'Máy chủ chưa xác nhận bắt đầu bài thi.'},503);
  }
}
