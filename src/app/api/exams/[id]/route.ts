import {withExamRead} from '@/server/examReadSnapshot';
import {ExamMutationForbidden} from '@/server/examAuthority';
import {examPublicationError} from '@/utils/examPublication';
import {privateExamClone} from '@/server/examClone';
import { studentPaper } from '@/server/studentPaper';
import { authErrorResponse } from '@/server/authErrors';
import { scheduleBlock } from '@/server/examAttempt';
import { ExamEditConflict, examVersion, validEditRevision, checkEditRevision } from '@/server/examVersion';
import { examSettingsError, mergeExamSettings } from '@/utils/examSettings';
import { isDeepStrictEqual } from 'node:util';
import { validExamQuestionSet } from '@/utils/examReview';
import { ExamHasSubmissions, examDeletionBlocked, ExamHasAssignments, examAssignmentDeletionBlocked } from '@/server/examDeletion';
import { admits } from '@/server/examPin';
import { NextRequest, NextResponse } from 'next/server';
import { examService } from '@/server/examService';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';

// Optional for older API integrations; the editor binds reads/writes to the
// authenticated account that opened its draft, never to a local token.
function editorIdentityConflict(request: NextRequest, actual: string | null) {
  const expected=request.headers.get('x-zenox-expected-user');
  if(expected===null || expected===actual)return null;
  return NextResponse.json({success:false,code:'EXAM_EDITOR_IDENTITY_CHANGED',
    error:'Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản đã mở đề.'},
    {status:409,headers:{'Cache-Control':'private, no-store'}});
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Exam ID is required' }, { status: 400 });
    }
    const identity=await getAuthUser(request);
    return await withExamRead(identity,async (tx,currentUser)=>{
      const conflict=editorIdentityConflict(request,currentUser?.userId??null);
      if(conflict)return conflict;
      const exam = await examService.getExam(id,tx);
      if (!exam) {
        return NextResponse.json({ success: false, error: 'Exam not found' }, { status: 404,headers:{'Cache-Control':'private, no-store'} });
      }

      const isAuthorOrAdmin = Boolean(currentUser && (currentUser.userId === exam.authorId || isAdminOrOwner(currentUser)));

      // If exam is private and caller is not the author or admin
      if (exam.isPublic === false && !isAuthorOrAdmin) {
        return NextResponse.json(
          { success: false, error: 'Đề thi này đang ở chế độ riêng tư' },
          { status: 403,headers:{'Cache-Control':'private, no-store'} }
        );
      }

      const serverNow=Date.now();
      // DATA PRIVACY: If caller is NOT the author or admin, sanitize and strictly strip all answers
      if (!isAuthorOrAdmin) {
        const scheduleBlocked=scheduleBlock(exam.settings,serverNow);
        if(scheduleBlocked)return NextResponse.json({success:true,scheduleBlocked,serverNow,isAuthor:false,exam:studentPaper(exam,false)},{headers:{'Cache-Control':'private, no-store'}});
        if (exam.settings?.password && !await admits(id,request.headers.get('x-exam-ticket'),tx)) {
          return NextResponse.json({success:true,locked:true,serverNow,isAuthor:false,exam:studentPaper(exam,false)},{headers:{'Cache-Control':'private, no-store'}});
        }

        return NextResponse.json({ success: true, exam: studentPaper(exam,true), examVersion:examVersion(exam), serverNow, isAuthor: false }, {headers:{'Cache-Control':'private, no-store'}});
      }

      return NextResponse.json({ success: true, exam, examVersion:examVersion(exam), serverNow, isAuthor: true }, {headers:{'Cache-Control':'private, no-store'}});
    });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Chưa thể xác nhận đề thi. Hãy thử lại.' }, { status: 503, headers:{'Cache-Control':'private, no-store'} });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const currentUser = await getAuthUser(request);
    const conflict=editorIdentityConflict(request,currentUser?.userId??null);
    if(conflict)return conflict;
    if (!currentUser) {
      return NextResponse.json({ success: false, error: 'Vui lòng đăng nhập' }, { status: 401 });
    }

    const existing = await examService.getExam(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy đề thi' }, { status: 404 });
    }

    // Only author or admin can update the exam
    const isAuthorized = existing.authorId === currentUser.userId || isAdminOrOwner(currentUser);
    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền chỉnh sửa đề thi của người khác' },
        { status: 403 }
      );
    }

    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Dữ liệu cập nhật không hợp lệ.' }, { status: 400 });
    }
    if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim()) ||
        body.durationMinutes !== undefined && (!Number.isInteger(body.durationMinutes) || body.durationMinutes < 1 || body.durationMinutes > 300) ||
        body.isPublic !== undefined && typeof body.isPublic !== 'boolean' ||
        body.settings !== undefined && (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings))) {
      return NextResponse.json({ success: false, error: 'Kiểm tra tên đề, thời gian và cấu hình.' }, { status: 400 });
    }
    if(body.editRevision!==undefined&&!validEditRevision(body.editRevision))return NextResponse.json({success:false,error:'Phiên bản chỉnh sửa không hợp lệ.'},{status:400});
    checkEditRevision(body.editRevision,existing);
    const settingsIssue = examSettingsError(body.settings);
    if (settingsIssue) return NextResponse.json({ success: false, error: settingsIssue }, { status: 400 });
    const mergedSettings=body.settings===undefined?existing.settings:mergeExamSettings(existing.settings,body.settings);
    const mergedIssue=body.settings===undefined?null:examSettingsError(mergedSettings);
    if(mergedIssue)return NextResponse.json({success:false,error:mergedIssue},{status:400});
    const questionsChanged = body.questions !== undefined && !isDeepStrictEqual(body.questions, JSON.parse(JSON.stringify(existing.questions)));
    if (questionsChanged && !validExamQuestionSet(body.questions)) {
      return NextResponse.json({ success: false, error: 'Kiểm tra nội dung, mã câu hỏi, điểm và đáp án trước khi lưu.' }, { status: 400 });
    }
    if (questionsChanged && (existing.submissionCount ?? 0) > 0) {
      return NextResponse.json({ success: false, error: 'Đề đã có bài nộp. Nhân bản đề để thay đổi câu hỏi mà không ảnh hưởng kết quả cũ.' }, { status: 409 });
    }
    if(questionsChanged&&body.editRevision===undefined)throw new ExamEditConflict('Tải lại phiên bản đề hiện tại trước khi thay đổi câu hỏi.');
    const questions = questionsChanged ? body.questions : existing.questions;
    const updatedExam = {
      ...existing,
      title: body.title === undefined ? existing.title : body.title.trim(),
      durationMinutes: body.durationMinutes ?? existing.durationMinutes,
      isPublic: body.isPublic ?? existing.isPublic,
      settings: mergedSettings,
      questions,
      totalQuestions: questions.length,
    };
    if(existing.isPublic===false&&updatedExam.isPublic===true){
      const issue=examPublicationError(updatedExam);if(issue)return NextResponse.json({success:false,error:issue},{status:400});
    }
    await examService.saveExam(updatedExam, {durable:true,expected:existing,authority:{actorId:currentUser.userId,session:currentUser}});
    return NextResponse.json({ success: true, exam: updatedExam });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:error.code,error:error.message},{status:403});
    if (error instanceof ExamEditConflict) return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:error.message},{status:409});
    return NextResponse.json({ success: false, error: 'Máy chủ chưa xác nhận lưu đề.' }, { status: 503 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const currentUser = await getAuthUser(request);
    if (!currentUser) {
      return NextResponse.json({ success: false, error: 'Vui lòng đăng nhập' }, { status: 401 });
    }

    const existing = await examService.getExam(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy đề thi' }, { status: 404 });
    }

    // Only author or admin can delete the exam
    const isAuthorized = existing.authorId === currentUser.userId || isAdminOrOwner(currentUser);
    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền xóa đề thi của người khác' },
        { status: 403 }
      );
    }

    const confirmed=request.headers.get('x-exam-edit-revision');
    if(confirmed!==null&&!validEditRevision(confirmed))return NextResponse.json({success:false,error:'Phiên bản xác nhận xóa đề không hợp lệ.'},{status:400});
    checkEditRevision(confirmed??undefined,existing);
    if(!existing.editRevision)throw new ExamEditConflict();
    const success = await examService.deleteExam(id,existing.editRevision,{actorId:currentUser.userId,session:currentUser});
    if (!success) {
      return NextResponse.json({ success: false, error: 'Không thể xóa đề thi' }, { status: 400 });
    }
    return NextResponse.json({ success: true, message: 'Đã xóa đề thi thành công' });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:error.code,error:error.message},{status:403});
    if (error instanceof ExamHasSubmissions) return NextResponse.json({success:false,error:examDeletionBlocked}, {status:409});
    if (error instanceof ExamHasAssignments) return NextResponse.json({success:false,code:'EXAM_HAS_ASSIGNMENTS',error:examAssignmentDeletionBlocked}, {status:409});
    if(error instanceof ExamEditConflict)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Đề đã thay đổi kể từ lúc xác nhận. Tải lại danh sách và kiểm tra trước khi xóa.'},{status:409});
    return NextResponse.json({ success: false, error: 'Máy chủ chưa xác nhận xóa đề.' }, { status: 503 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const currentUser = await getAuthUser(request);
    if (!currentUser) {
      return NextResponse.json({ success: false, error: 'Vui lòng đăng nhập để thực hiện' }, { status: 401 });
    }

    const existing = await examService.getExam(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy đề thi' }, { status: 404 });
    }

    // Copying includes the answer key, so public visibility alone is not sufficient.
    const isAuthorized = existing.authorId === currentUser.userId || isAdminOrOwner(currentUser);
    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền nhân bản đề thi này' },
        { status: 403 }
      );
    }

    const body=request.body===null?{}:await request.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body)||
      body.action!==undefined&&body.action!=='clone'||
      body.title!==undefined&&(typeof body.title!=='string'||!body.title.trim()))
      return NextResponse.json({success:false,error:'Dữ liệu nhân bản không hợp lệ.'},{status:400});
    const clonedExam=privateExamClone(existing,currentUser.userId,body.title?.trim()||existing.title+' (Bản sao)');
    await examService.saveExam(clonedExam,{source:id,sourceRevision:existing.editRevision,durable:true,createOnly:true,authority:{actorId:currentUser.userId,session:currentUser}});
    return NextResponse.json({ success: true, exam: clonedExam });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:error.code,error:error.message},{status:403});
    if(error instanceof ExamEditConflict)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:error.message},{status:409});
    return NextResponse.json({success:false,error:'Chưa xác nhận được bản sao. Kiểm tra danh sách đề trước khi thử lại.'},{status:503});
  }
}
