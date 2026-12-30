import {recordExamIp} from '@/server/examIp';
import {editorIdentityConflict} from '@/server/examEditorIdentity';
import {withExamRead} from '@/server/examReadSnapshot';
import { calculateSubmissionScore, InvalidExamScore } from '@/server/submissionScore';
import { normalizeProctoringReport } from '@/server/proctoringPayload';
import { isObject,validAttemptId,validAnswerMap,answersFitQuestions,InvalidAnswersForExam } from '@/server/submissionPayload';
import { authErrorResponse } from '@/server/authErrors';
import { ExamScheduleConflict, expectedAttemptIdentityMatches, attemptIdentityChanged } from '@/server/examAttempt';
import { ExamVersionChanged, examVersion } from '@/server/examVersion';
import { admits, ExamAccessChanged } from '@/server/examPin';
import { NextRequest, NextResponse } from 'next/server';
import { examService } from '@/server/examService';
import { managesExam, studentResult, resultPolicy, privateResultHeaders } from '@/server/resultPolicy';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';

export async function GET(request: NextRequest) {
  try {
    const identity = await getAuthUser(request,{rejectInvalid:true});
    if (!identity) {
      return NextResponse.json({ success: false, error: 'Vui lòng đăng nhập' }, { status: 401,headers:privateResultHeaders });
    }

    return await withExamRead(identity,async(tx,actor)=>{
      const currentUser=actor!;
      const conflict=editorIdentityConflict(request,currentUser.userId);
      if(conflict)return conflict;
      const { searchParams } = new URL(request.url);
      const examId = searchParams.get('examId') || undefined;
      const isMyHistory = searchParams.get('myHistory') === 'true';
      const includePaper = searchParams.get('includePaper') === 'true';
      if (includePaper && (!examId || isMyHistory)) return NextResponse.json({success:false,error:'Cần mã đề cho bảng điểm.'},{status:400,headers:privateResultHeaders});

      if (examId && !isMyHistory) {
        const exam = await examService.getExam(examId,tx);
        if (!exam) return NextResponse.json({ success: false, error: 'Không tìm thấy đề thi' }, { status: 404,headers:privateResultHeaders });
        if (managesExam(exam, currentUser)) {
          const submissions = await examService.getSubmissions(examId,undefined,tx);
          return NextResponse.json({ success: true, submissions, isAuthor: true, ...(includePaper?{exam,examVersion:examVersion(exam),...(submissions.some(s=>s.paperId)?{papers:await examService.getSubmissionPapers(exam,submissions,tx)}:{})}:{}) }, { headers: privateResultHeaders });
        }
        if (includePaper) return NextResponse.json({success:false,error:'Không có quyền xem bảng điểm bài nộp'},{status:403,headers:privateResultHeaders});
        return NextResponse.json({ success: true, isAuthor: false,
          submissions: (await examService.getSubmissions(examId,currentUser.userId,tx)).map(s => studentResult(s, exam, currentUser)),
        }, { headers: privateResultHeaders });
      }
      if(isMyHistory&&searchParams.get('summary')==='true'){
      const rows=await examService.getHistoryRows(currentUser.userId,tx);
      const submissions=rows.map(row=>{
        const hidden=resultPolicy(row.exam,currentUser)==='hidden';
        return {id:row.id,examId:row.examId,examTitle:row.exam?.title||'Đề thi trắc nghiệm',submittedAt:row.submittedAt,
          score:hidden?null:row.score,totalScore:row.totalScore,scoreHidden:hidden};
      });
      return NextResponse.json({success:true,submissions},{headers:privateResultHeaders});
    }
    const mine = await examService.getSubmissions(undefined,currentUser.userId,tx);
      const exams = new Map(await Promise.all([...new Set(mine.map(s => s.examId))].map(async id =>
        [id, await examService.getExam(id,tx)] as const
      )));
      const submissions = mine.map(sub => {
        const exam = exams.get(sub.examId) ?? null;
        return { ...studentResult(sub, exam, currentUser), examTitle: exam?.title || 'Đề thi trắc nghiệm', totalQuestions: exam?.totalQuestions ?? 0 };
      });
      return NextResponse.json({ success: true, submissions }, { headers: privateResultHeaders });
    });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Chưa thể xác nhận danh sách bài nộp. Hãy thử lại.' }, { status: 503, headers: privateResultHeaders });
  }
}

export async function POST(request: NextRequest) {
  const receivedAt=Date.now();
  try {
    const currentUser = await getAuthUser(request, { rejectInvalid: true });
    if(!currentUser)return NextResponse.json({success:false,error:'Vui lòng đăng nhập để nộp bài.'},{status:401,headers:privateResultHeaders});
    const raw = await request.json().catch(()=>null);
    const body:any=raw;
    const invalid=(message:string)=>NextResponse.json({success:false,code:'INVALID_SUBMISSION_PAYLOAD',error:message},{status:400,headers:privateResultHeaders});
    if(!isObject(raw)||typeof body.examId!=='string'||!body.examId.trim()||body.examId.length>512)return invalid('Mã đề hoặc dữ liệu bài nộp không hợp lệ.');
    if(!expectedAttemptIdentityMatches(body.expectedUserId,currentUser?.userId??null)) {
      return NextResponse.json({success:false,code:'ATTEMPT_IDENTITY_CHANGED',error:attemptIdentityChanged},{status:409,headers:privateResultHeaders});
    }
    if(body.attemptId!==undefined&&!validAttemptId(body.attemptId))return invalid('Mã lượt thi không hợp lệ. Hãy giữ bản nháp.');
    if(body.answers!==undefined&&!validAnswerMap(body.answers))return invalid('Dữ liệu câu trả lời không hợp lệ. Bản nháp chưa bị xóa.');

    if((body.studentName!=null&&typeof body.studentName!=='string')||(body.studentPhone!=null&&typeof body.studentPhone!=='string'))return invalid('Thông tin người làm bài không hợp lệ.');
    const answers=body.answers===undefined?{}:body.answers as Record<number,import('@/types/exam').StudentAnswerValue>;
    // Other fields are checked below at their respective authorization boundaries.

    if (body.isPreview !== undefined && typeof body.isPreview !== 'boolean') {
      return NextResponse.json({success:false,error:'Chế độ làm bài không hợp lệ.'},{status:400});
    }

    if (body.examVersion !== undefined && (typeof body.examVersion !== 'string' || !/^[a-f0-9]{64}$/.test(body.examVersion))) {
      return NextResponse.json({success:false,error:'Phiên bản đề không hợp lệ.'},{status:400});
    }

    // Preview reveals grading information without creating a submission.
    // Check current manager authority before grading against that snapshot.
    if (body.isPreview) {
      return await withExamRead(currentUser,async(tx,viewer)=>{
        const paper=await examService.getExam(body.examId,tx);
        if(!paper)return NextResponse.json({success:false},{status:404,headers:privateResultHeaders});
        if(!managesExam(paper,viewer)){
          return NextResponse.json({success:false,error:'Chỉ người tạo đề hoặc quản trị viên được làm thử.'},{status:403,headers:privateResultHeaders});
        }
        if(body.examVersion!==undefined&&body.examVersion!==examVersion(paper))throw new ExamVersionChanged();
        if(!answersFitQuestions(paper.questions,answers))throw new InvalidAnswersForExam();
        const {score,totalScore}=calculateSubmissionScore(paper,answers);
        const previewSub={
          id:`preview-${Date.now()}`,examId:paper.id,userId:viewer!.userId,
          studentName:`${viewer!.fullName} (Giáo viên làm thử)`,studentPhone:null,
          answers,score,totalScore,submittedAt:new Date().toISOString(),
          proctoringReport:normalizeProctoringReport(body.proctoringReport),isPreview:true,
        };
        return NextResponse.json({success:true,submission:previewSub},{headers:privateResultHeaders});
      });
    }

    const paper=await examService.getExam(body.examId);
    if(!paper)return NextResponse.json({success:false},{status:404});
    const manager=currentUser&&(paper.authorId===currentUser.userId||isAdminOrOwner(currentUser));
    if(!manager&&(paper.isPublic===false||(paper.settings?.password&&!await admits(paper.id,body.ticket))))throw new ExamAccessChanged();
    const version=body.examVersion??examVersion(paper);

    const studentName=currentUser.fullName || 'Học sinh';
    const studentPhone=currentUser.phone || null;
    const userId=currentUser.userId;
    const attemptId = body.attemptId as string|undefined;

    const submission = await examService.submitExam({
      examId: body.examId,
      attemptId,
      examVersion:version,
      attemptToken:body.attemptToken,
      userId,
      studentName,
      studentPhone,
      answers,
      proctoringReport: body.proctoringReport,
    }, { durable: true, receivedAt, access:{manager:Boolean(currentUser&&isAdminOrOwner(currentUser)),ticket:body.ticket,session:currentUser??undefined} });
    if(!submission.alreadySubmitted)await recordExamIp(request,userId,'exam_submit',submission.id,paper.id);
    // The grade is durable now. A later read failure or credential revocation
    // must not turn a committed grade into a misleading failed submission.
    // Fresh authority determines what can be shown; uncertain identity/policy
    // gets a hidden-score receipt, never stale manager access.
    let receipt=studentResult(submission,null,null);
    try {
      const viewer=currentUser?await getAuthUser(request):null;
      if(!currentUser||viewer?.userId===currentUser.userId){
        receipt=await withExamRead(viewer,async(tx,actor)=>studentResult(submission,await examService.getExam(body.examId,tx),actor));
      }
    } catch {}
    return NextResponse.json({ success: true, alreadySubmitted:submission.alreadySubmitted===true, submission:receipt }, { headers: privateResultHeaders });
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof InvalidExamScore)return NextResponse.json({success:false,code:error.code,error:error.message},{status:409,headers:privateResultHeaders});
    if(error instanceof InvalidAnswersForExam)return NextResponse.json({success:false,code:'INVALID_SUBMISSION_PAYLOAD',error:error.message},{status:400,headers:privateResultHeaders});
    if(error instanceof ExamAccessChanged)return NextResponse.json({success:false,code:error.code,error:error.message},{status:403,headers:privateResultHeaders});
    if(error instanceof ExamScheduleConflict)return NextResponse.json({success:false,code:error.code,error:error.message},{status:409,headers:privateResultHeaders});
    if (error instanceof ExamVersionChanged) return NextResponse.json({success:false,code:'EXAM_VERSION_CHANGED',error:error.message},{status:409,headers:privateResultHeaders});
    return NextResponse.json({
      success: false,
      error: 'Máy chủ chưa xác nhận nộp bài. Hãy thử lại.',
    }, { status: 503 });
  }
}
