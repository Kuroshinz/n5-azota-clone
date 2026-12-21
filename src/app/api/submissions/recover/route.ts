import {withExamRead} from '@/server/examReadSnapshot';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/server/authService';
import { authErrorResponse } from '@/server/authErrors';
import { expectedAttemptIdentityMatches, readAttemptToken } from '@/server/examAttempt';
import { examService } from '@/server/examService';
import { isObject, validAttemptId } from '@/server/submissionPayload';
import { privateResultHeaders } from '@/server/resultPolicy';

// Read-only confirmation of a possibly committed submission. The signed
// original lease is proof of the attempt; expiry or a later source edit does
// not prevent finding an existing result, but never authorizes new grading.
export async function POST(req:NextRequest){
  const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:privateResultHeaders});
  try{
    const body=await req.json().catch(()=>null);
    if(!isObject(body)||typeof body.examId!=='string'||!body.examId.trim()||body.examId.length>512||
      !validAttemptId(body.attemptId)||typeof body.examVersion!=='string'||!/^[a-f0-9]{64}$/.test(body.examVersion)){
      return reply({success:false,error:'Không xác định được lượt thi cần kiểm tra.'},400);
    }
    const viewer=await getAuthUser(req,{rejectInvalid:true});
    const userId=viewer?.userId??null;
    if(!expectedAttemptIdentityMatches(body.expectedUserId,userId)||
      !readAttemptToken(body.attemptToken,{examId:body.examId,userId,attemptId:body.attemptId,examVersion:body.examVersion})){
      return reply({success:false,error:'Không xác nhận được quyền kiểm tra lượt thi này. Hãy dùng đúng phiên đăng nhập ban đầu.'},403);
    }
    const {examId,attemptId}=body;
    const submissionId=await withExamRead(viewer,tx=>examService.confirmSubmittedAttempt(examId,userId,attemptId,tx));
    if(!submissionId)return reply({success:false,error:'Chưa tìm thấy bài đã nộp cho lượt này; bản nháp vẫn được giữ. Hãy thử lại hoặc liên hệ giáo viên.'},404);
    return reply({success:true,submissionId});
  }catch(error){
    const auth=authErrorResponse(error);if(auth)return auth;
    return reply({success:false,error:'Chưa thể kiểm tra bài nộp. Hãy giữ bản nháp và thử lại.'},503);
  }
}
