import { authErrorResponse } from '@/server/authErrors';
import { ExamEditConflict, validEditRevision } from '@/server/examVersion';
import { examSettingsError, mergeExamSettings } from '@/utils/examSettings';
import { isDeepStrictEqual } from 'node:util';
import { NextRequest, NextResponse } from 'next/server';
import { examService,ExamReadUnavailable } from '@/server/examService';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';
import { validExamQuestionSet } from '@/utils/examReview';

export async function GET(request: NextRequest) {
  const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
  try {
    const currentUser = await getAuthUser(request);
    const { searchParams } = new URL(request.url);
    const isPublicQuery = searchParams.get('public') === 'true';

    // 1. Authenticated user viewing their own exam dashboard (Strict Isolation)
    if (currentUser && !isPublicQuery) {
      if (searchParams.get('all') === 'true' && isAdminOrOwner(currentUser)) {
        const exams = await examService.listExams();
        return reply({ success: true, exams });
      }
      const exams = await examService.listExams(currentUser.userId);
      return reply({ success: true, exams });
    }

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
    if (!currentUser) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để tạo đề thi' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body))return NextResponse.json({success:false,error:'Dữ liệu tạo đề không hợp lệ.'},{status:400});
    const authorId = currentUser.userId;
    const publishing = body.publish === true;

    if (body.rawText && !publishing) {
      const scheduleIssue = examSettingsError(body.settings);
      if (scheduleIssue) return NextResponse.json({ success: false, error: scheduleIssue }, { status: 400 });
      const duration=body.durationMinutes===undefined?45:Number(body.durationMinutes);
      if(typeof body.rawText!=='string'||!body.rawText.trim()||!Number.isInteger(duration)||duration<1||duration>300)
        return NextResponse.json({success:false,error:'Kiểm tra văn bản đề và thời gian làm bài (1–300 phút).'}, {status:400});
      const exam = await examService.createExamFromText(body.rawText, {
        title: body.title,
        durationMinutes: duration,
        settings: mergeExamSettings(undefined,body.settings),
        authorId,
        isPublic: body.isPublic !== undefined ? Boolean(body.isPublic) : true,
      });
      return NextResponse.json({ success: true, exam });
    }

    const targetExam = body.exam || (body.id && body.title && body.questions ? body : null);

    if (targetExam) {
      if(typeof targetExam!=='object'||Array.isArray(targetExam))return NextResponse.json({success:false,error:'Dữ liệu đề không hợp lệ.'},{status:400});
      const scheduleIssue = examSettingsError(targetExam.settings);
      if (scheduleIssue) return NextResponse.json({ success: false, error: scheduleIssue }, { status: 400 });
      if (publishing) {
        try {
          if (typeof targetExam.id !== 'string' || !targetExam.id ||
              typeof targetExam.title !== 'string' || !targetExam.title.trim() ||
              !Number.isInteger(targetExam.durationMinutes) ||
              targetExam.durationMinutes < 1 || targetExam.durationMinutes > 300 ||
              !validExamQuestionSet(targetExam.questions)) {
            return NextResponse.json({ success: false, error: 'Kiểm tra tên đề, thời gian, điểm và đáp án trước khi xuất bản.' }, { status: 400 });
          }
        } catch {
          return NextResponse.json({ success: false, error: 'Dữ liệu câu hỏi không hợp lệ.' }, { status: 400 });
        }
        targetExam.totalQuestions = targetExam.questions.length;
      }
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
      if(existing&&publishing&&targetExam.editRevision===undefined)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Mã đề này đã được lưu. Mở đề trong danh sách để kiểm tra trước khi chỉnh sửa; dữ liệu hiện tại không bị ghi đè.'},{status:409});

      if (existing && (existing.submissionCount ?? 0) > 0 &&
          !isDeepStrictEqual(targetExam.questions, JSON.parse(JSON.stringify(existing.questions)))) {
        return NextResponse.json({ success: false, error: 'Đề đã có bài nộp. Nhân bản đề để thay đổi câu hỏi mà không ảnh hưởng kết quả cũ.' }, { status: 409 });
      }
      if (existing && isAdminOrOwner(currentUser)) {
        targetExam.authorId = existing.authorId;
      } else {
        targetExam.authorId = authorId;
      }
      if (targetExam.isPublic === undefined) targetExam.isPublic = true;
      try {
        await examService.saveExam(targetExam, { durable: publishing, expected:existing ?? undefined, createOnly:!existing });
      } catch (error) {
        if (error instanceof ExamEditConflict) return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:error.message},{status:409});
        if (!publishing) throw error;
        console.error('Unable to publish exam to PostgreSQL', { name: error instanceof Error ? error.name : 'UnknownError' });
        return NextResponse.json({
          success: false,
          error: 'Máy chủ chưa xác nhận lưu đề. Kiểm tra kết nối rồi thử lại, các câu đang soạn vẫn ở trên màn hình.',
        }, { status: 503 });
      }
      return NextResponse.json({ success: true, exam: targetExam });
    }

    return NextResponse.json({ success: false, error: 'Thiếu rawText hoặc exam payload' }, { status: 400 });
  } catch (error: any) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof ExamReadUnavailable)return NextResponse.json({success:false,error:error.message},{status:503,headers:{'Cache-Control':'private, no-store'}});
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
