import {editorIdentityConflict} from '@/server/examEditorIdentity';
import {readClassroomRole} from '@/classroom/role';
import {isDatabaseConfigured} from '@/server/prisma';
import {withExamRead} from '@/server/examReadSnapshot';
import {ExamMutationForbidden} from '@/server/examAuthority';
import {examPublicationError} from '@/utils/examPublication';
import { authErrorResponse } from '@/server/authErrors';
import { ExamEditConflict, validEditRevision } from '@/server/examVersion';
import { examSettingsError, mergeExamSettings } from '@/utils/examSettings';
import { isDeepStrictEqual } from 'node:util';
import { NextRequest, NextResponse } from 'next/server';
import { examService,ExamReadUnavailable } from '@/server/examService';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';
import { validExamQuestionSet } from '@/utils/examReview';
import { parseExamText } from '@/parser/examParser';
import { MAX_DOCUMENT_TEXT_CHARS } from '@/parser/documentLimits';
import { randomUUID } from 'node:crypto';

export async function GET(request: NextRequest) {
  const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
  try {
    const { searchParams } = new URL(request.url);
    const isPublicQuery = searchParams.get('public') === 'true';
    const currentUser = isPublicQuery ? null : await getAuthUser(request,{rejectInvalid:true});

    // 1. Authenticated user viewing their own exam dashboard (Strict Isolation)
    if (currentUser && !isPublicQuery) {
      return await withExamRead(currentUser,async(tx,actor)=>{
        const conflict=editorIdentityConflict(request,actor?.userId??null);
        if(conflict)return conflict;
        const all=searchParams.get('all')==='true'&&isAdminOrOwner(actor);
        if(isDatabaseConfigured&&!isAdminOrOwner(actor)&&await readClassroomRole(tx,actor!.userId)!=='teacher')return reply({success:true,exams:[]});
        const exams=await (searchParams.get('summary')==='true'?examService.listOwnedExamSummaries(all?undefined:actor!.userId,tx):examService.listExams(all?undefined:actor!.userId,tx));
        return reply({success:true,exams});
      });
    }

    const conflict=editorIdentityConflict(request,null);
    if(conflict)return conflict;
    // Public catalog never retrieves private papers or raw answer keys.
    const publicExams = await examService.listPublicExams();
    return reply({ success: true, exams: publicExams });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return reply({ success: false, error: 'Chưa thể xác nhận danh sách đề thi. Hãy thử lại.' }, 503);
  }
}

export async function POST(request: NextRequest) {
  try {
    const currentUser = await getAuthUser(request);
    const conflict=editorIdentityConflict(request,currentUser?.userId??null);
    if(conflict)return conflict;
    if (!currentUser) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để tạo đề thi' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body))return NextResponse.json({success:false,error:'Dữ liệu tạo đề không hợp lệ.'},{status:400});
    const authorId = currentUser.userId;
    if(body.publish!==undefined && typeof body.publish!=='boolean')return NextResponse.json({success:false,error:'Chế độ xuất bản không hợp lệ.'},{status:400});
    const publishing = body.publish === true;

    if (body.rawText !== undefined && !publishing) {
      // Apply the same conversion/source limit to legacy direct imports,
      // not just UI file uploads. Reject before trim/regex parsing or save.
      if(typeof body.rawText==='string'&&body.rawText.length>MAX_DOCUMENT_TEXT_CHARS){
        return NextResponse.json({success:false,error:'Nội dung đề quá lớn (8 triệu ký tự). Hãy chia nội dung thành các đề nhỏ hơn.'},{status:413});
      }
      const scheduleIssue = examSettingsError(body.settings);
      if (scheduleIssue) return NextResponse.json({ success: false, error: scheduleIssue }, { status: 400 });
      const duration=body.durationMinutes===undefined?45:Number(body.durationMinutes);
      if(typeof body.rawText!=='string'||!body.rawText.trim()||!Number.isInteger(duration)||duration<1||duration>300||
        (body.title!==undefined&&(typeof body.title!=='string'||!body.title.trim()))||
        (body.isPublic!==undefined&&typeof body.isPublic!=='boolean'))
        return NextResponse.json({success:false,error:'Kiểm tra văn bản đề, tên đề và thời gian làm bài (1–300 phút).'}, {status:400});
      // The old raw-import endpoint also persists an exam. Review before saving,
      // use a collision-resistant ID, and never confirm a memory-only production write.
      const exam = parseExamText(body.rawText, {
        id: 'exam-'+randomUUID(), title: body.title?.trim(), durationMinutes: duration,
      });
      if(!validExamQuestionSet(exam.questions))return NextResponse.json({success:false,error:'Kiểm tra nội dung, điểm và đáp án trước khi lưu.'},{status:400});
      exam.settings=mergeExamSettings(undefined,body.settings);
      exam.authorId=authorId;
      exam.isPublic=body.isPublic??true;
      await examService.saveExam(exam,{durable:true,createOnly:true,authority:{actorId:authorId,session:currentUser}});
      return NextResponse.json({ success: true, exam });
    }

    const targetExam = body.exam || (body.id && body.title && body.questions ? body : null);

    if (targetExam) {
      if(typeof targetExam!=='object'||Array.isArray(targetExam))return NextResponse.json({success:false,error:'Dữ liệu đề không hợp lệ.'},{status:400});
      const scheduleIssue = examSettingsError(targetExam.settings);
      if (scheduleIssue) return NextResponse.json({ success: false, error: scheduleIssue }, { status: 400 });
      if(typeof targetExam.id!=='string'||!targetExam.id.trim()||
        typeof targetExam.title!=='string'||!targetExam.title.trim()||
        (targetExam.durationMinutes!==undefined&&(!Number.isInteger(targetExam.durationMinutes)||targetExam.durationMinutes<1||targetExam.durationMinutes>300))||
        (targetExam.isPublic!==undefined&&typeof targetExam.isPublic!=='boolean'))
        return NextResponse.json({success:false,error:'Kiểm tra mã đề, tên đề, thời gian và chế độ công khai.'},{status:400});
      const targetId = targetExam.id;
      let existing = null;
      if (targetId) {
        existing = await examService.getExam(targetId);
        if (existing && existing.authorId !== authorId && !isAdminOrOwner(currentUser)) {
          return NextResponse.json(
            { success: false, error: 'Bạn không có quyền chỉnh sửa đề thi của người khác' },
            { status: 403 }
          );
        }
      }

      const mergedSettings=mergeExamSettings(existing?.settings,targetExam.settings);
      const mergedIssue=examSettingsError(mergedSettings);
      if(mergedIssue)return NextResponse.json({success:false,error:mergedIssue},{status:400});
      targetExam.settings=mergedSettings;

      if(targetExam.editRevision!==undefined&&!validEditRevision(targetExam.editRevision))return NextResponse.json({success:false,error:'Phiên bản chỉnh sửa không hợp lệ.'},{status:400});
      if(targetExam.editRevision!==undefined&&targetExam.editRevision!==existing?.editRevision)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Đề đã được cập nhật ở phiên khác. Hãy tải lại trước khi lưu.'},{status:409});
      if(existing&&targetExam.editRevision===undefined)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Mã đề này đã được lưu. Mở đề trong danh sách để kiểm tra trước khi chỉnh sửa; dữ liệu hiện tại không bị ghi đè.'},{status:409});

      const questionsChanged=!existing||!isDeepStrictEqual(targetExam.questions,JSON.parse(JSON.stringify(existing.questions)));
      if((publishing||questionsChanged)&&!validExamQuestionSet(targetExam.questions))
        return NextResponse.json({success:false,error:'Kiểm tra nội dung, mã câu hỏi, điểm và đáp án trước khi lưu.'},{status:400});
      if(existing&&questionsChanged&&(existing.submissionCount??0)>0&&body.preserveHistory!==true)
        return NextResponse.json({success:false,error:'Đề đã có bài nộp. Nhân bản đề để thay đổi câu hỏi mà không ảnh hưởng kết quả cũ.'},{status:409});
      if(publishing&&!existing&&targetExam.durationMinutes===undefined)
        return NextResponse.json({success:false,error:'Kiểm tra thời gian làm bài trước khi xuất bản.'},{status:400});
      if(!existing&&targetExam.createdAt!==undefined&&(typeof targetExam.createdAt!=='string'||!Number.isFinite(Date.parse(targetExam.createdAt))))
        return NextResponse.json({success:false,error:'Ngày tạo đề không hợp lệ.'},{status:400});

      // Persist only the server-authorized fields. Omitted legacy metadata
      // is not consent to publish a private paper or reset an existing duration.
      const exam = {
        id:targetExam.id,title:targetExam.title.trim(),
        durationMinutes:targetExam.durationMinutes??existing?.durationMinutes??45,
        questions:targetExam.questions,totalQuestions:targetExam.questions.length,
        createdAt:existing?.createdAt??targetExam.createdAt??new Date().toISOString(),
        authorId:existing?existing.authorId:authorId,
        isPublic:targetExam.isPublic??existing?.isPublic??true,
        settings:mergedSettings,
      };
      if(existing?.isPublic===false&&exam.isPublic===true){
        const issue=examPublicationError(exam);if(issue)return NextResponse.json({success:false,error:issue},{status:400});
      }
      await examService.saveExam(exam,{durable:true,expected:existing??undefined,createOnly:!existing,versionedEdit:body.preserveHistory===true,authority:{actorId:authorId,session:currentUser}});
      return NextResponse.json({ success: true, exam });
    }

    return NextResponse.json({ success: false, error: 'Thiếu rawText hoặc exam payload' }, { status: 400 });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:error.code,error:error.message},{status:403});
    if(error instanceof ExamReadUnavailable)return NextResponse.json({success:false,error:error.message},{status:503,headers:{'Cache-Control':'private, no-store'}});
    if(error instanceof ExamEditConflict)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:error.message},{status:409});
    return NextResponse.json({success:false,error:'Máy chủ chưa xác nhận lưu đề. Kiểm tra kết nối rồi thử lại.'},{status:503});
  }
}
