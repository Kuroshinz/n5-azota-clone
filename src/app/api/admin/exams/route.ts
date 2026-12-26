import {accountIdentityConflict} from '@/server/accountIdentity';
import {withAdminRead,adminReadFailure,privateReadHeaders} from '@/server/adminReadAuthority';
import {ExamMutationForbidden} from '@/server/examAuthority';
import {updateExamVisibility,InvalidExamPublication} from '@/server/examVisibility';
import {examPublicationError} from '@/utils/examPublication';
import {privateExamClone} from '@/server/examClone';
import {buildExamAnalytics} from '@/server/adminExamAnalytics';
import {readExamAnalyticsSnapshot} from '@/server/adminExamAnalyticsSnapshot';
import { authErrorResponse } from '@/server/authErrors';
import { ExamEditConflict, validEditRevision, checkEditRevision, rowEditRevision } from '@/server/examVersion';
import { examCode, normalizeExamCode } from '@/utils/examCode';
import { examSettingsError, mergeExamSettings } from '@/utils/examSettings';
import { deleteEmptyExams, ExamHasSubmissions, examDeletionBlocked, ExamHasAssignments, examAssignmentDeletionBlocked, type ExamDeletionRevision } from '@/server/examDeletion';
import { safeJSON } from '@/server/examPin';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { getAuthUser , isAdminOrOwner } from '@/server/authService';

function unavailable() {
  return NextResponse.json({ success: false, error: 'Chưa xác nhận được dữ liệu từ PostgreSQL. Hãy tải lại để kiểm tra.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * GET /api/admin/exams
 * Returns all exams across all teachers or single exam detail / analytics
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!auth || !isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền truy cập' },
        { status: 403,headers:privateReadHeaders }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const { searchParams } = new URL(req.url);
    const examDetailId = searchParams.get('id');
    const isAnalytics = searchParams.get('analytics') === 'true';

    if (examDetailId) {
      if (isAnalytics) {
        const snapshot=await readExamAnalyticsSnapshot(examDetailId,auth);
        if(!snapshot)return NextResponse.json({success:false,error:'Đề thi không tồn tại'},{status:404,headers:privateReadHeaders});
        const {exam,submissions}=snapshot;
        return NextResponse.json({
          success:true,exam,analytics:buildExamAnalytics(exam.questions,submissions),
        },{headers:{'Cache-Control':'private, no-store'}});
      }
      const { examService } = await import('@/server/examService');
      const exam = await withAdminRead(auth,tx=>examService.getExam(examDetailId,tx));
      if (!exam) {
        return NextResponse.json({ success: false, error: 'Đề thi không tồn tại' }, { status: 404,headers:privateReadHeaders });
      }

      return NextResponse.json({ success: true, exam },{headers:privateReadHeaders});
    }

    const input = (searchParams.get('q') || '').toLowerCase().trim();
    const code = normalizeExamCode(input);
    const query = code ? '' : input;
    const visibility = searchParams.get('visibility'); // 'public', 'private', or null



    try {
      const exams = await withAdminRead(auth,tx=>tx.exam.findMany({
        where: {
          AND: [
            visibility === 'public' ? { isPublic: true } : visibility === 'private' ? { isPublic: false } : {},
            query ? {
              OR: [
                { id: { contains: query, mode: 'insensitive' } },
                { title: { contains: query, mode: 'insensitive' } },
                { author: { fullName: { contains: query, mode: 'insensitive' } } }
              ]
            } : {}
          ]
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          durationMinutes: true,
          totalQuestions: true,
          isPublic: true,
          settingsJson: true,
          questionsJson: true,
          authorId: true,
          createdAt: true,
          author: {
            select: { id: true, fullName: true, phone: true, email: true }
          },
          _count: {
            select: { submissions: true }
          }
        }
      }));

      const summaries = [];
      for (const row of exams.filter(e=>!code || examCode(e.id)===code)) {
        // List only reads; use the real stored revision, including legacy PINs.
        const settingsJson=row.settingsJson;
        const {questionsJson,authorId,...summary}=row;
        let editRevision:string|null=null;
        // A malformed historical question payload remains visible, but cannot
        // be confirmed for deletion from the UI. Never expose it to the list.
        try { editRevision=rowEditRevision({...row,settingsJson}); } catch {}
        summaries.push({...summary,settingsJson:safeJSON(settingsJson),editRevision});
      }
      return NextResponse.json({success:true,exams:summaries},{headers:{'Cache-Control':'private, no-store'}});
    } catch(error) { return adminReadFailure(error)||unavailable(); }
  } catch (err: any) {
    const authFailure = adminReadFailure(err);
    if (authFailure) return authFailure;
    return unavailable();
  }
}

/**
 * POST /api/admin/exams
 * Clone / Duplicate Exam
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const body = await req.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body))return NextResponse.json({success:false,error:'Dữ liệu thao tác không hợp lệ.'},{status:400});
    const { action, examId } = body;

    if (action === 'bulk_delete' || action === 'bulk_visibility') {
      const { examIds, isPublic } = body;
      if (!Array.isArray(examIds) || !examIds.length ||
          !examIds.every(id => typeof id === 'string' && id.trim()) ||
          (action === 'bulk_visibility' && typeof isPublic !== 'boolean')) {
        return NextResponse.json({ success:false, error:'Danh sách đề hoặc trạng thái không hợp lệ.' }, {status:400});
      }
      const ids = Array.from(new Set<string>(examIds));
      let revisions:ExamDeletionRevision[]|undefined;
      if(body.editRevisions!==undefined){
        const entries:unknown=body.editRevisions;
        if(!Array.isArray(entries)||entries.length!==ids.length||
          entries.some(entry=>!entry||typeof entry!=='object'||!ids.includes(entry.id)||!validEditRevision(entry.revision))||
          new Set(entries.map(entry=>entry.id)).size!==ids.length)
          return NextResponse.json({success:false,error:'Danh sách phiên bản xác nhận không hợp lệ.'},{status:400});
        revisions=entries.map(({id,revision})=>({id,revision}));
      }
      const result = action === 'bulk_delete'
        ? {count: await deleteEmptyExams(ids,revisions,{actorId:auth!.userId,adminOnly:true,session:auth!})}
        : await updateExamVisibility(ids,isPublic,revisions,{actorId:auth!.userId,adminOnly:true,session:auth!});
      const verb = action === 'bulk_delete' ? 'xóa' : 'cập nhật';
      return NextResponse.json({success:true, count:result.count,
        message: `Đã ${verb} ${result.count}/${ids.length} đề thi.`});
    }

    if (action === 'clone') {
      if (typeof examId!=='string'||!examId.trim()) {
        return NextResponse.json({ success: false, error: 'Thiếu mã examId cần nhân bản' }, { status: 400 });
      }

      const { examService } = await import('@/server/examService');
      const original = await examService.getExam(examId);
      if (!original) {
        return NextResponse.json({ success: false, error: 'Không tìm thấy đề thi gốc' }, { status: 404 });
      }

      const cloned=privateExamClone(original,original.authorId||auth!.userId,'[Bản sao] '+original.title);
      await examService.saveExam(cloned,{source:examId,sourceRevision:original.editRevision,durable:true,createOnly:true,authority:{actorId:auth!.userId,adminOnly:true,session:auth!}});
      return NextResponse.json({
        success: true,
        message: 'Đã nhân bản đề thi thành công',
        exam: cloned,
      });
    }

    return NextResponse.json({ success: false, error: 'Hành động không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    if(err instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:err.code,error:err.message},{status:403});
    if (err instanceof InvalidExamPublication) return NextResponse.json({success:false,error:err.message},{status:400});
    if (err instanceof ExamHasSubmissions) return NextResponse.json({success:false,error:examDeletionBlocked}, {status:409});
    if (err instanceof ExamHasAssignments) return NextResponse.json({success:false,code:'EXAM_HAS_ASSIGNMENTS',error:examAssignmentDeletionBlocked}, {status:409});
    if (err instanceof ExamEditConflict) return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Đề đã thay đổi kể từ lúc xác nhận. Hãy tải lại danh sách và kiểm tra trước khi tiếp tục.'},{status:409});
    return unavailable();
  }
}

/**
 * PUT /api/admin/exams
 * Quick Edit exam metadata & Reassign author
 */
export async function PUT(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const body = await req.json().catch(()=>null);
    const invalid=(error:string)=>NextResponse.json({success:false,error},{status:400,headers:{'Cache-Control':'private, no-store'}});
    if(!body||typeof body!=='object'||Array.isArray(body))return invalid('Dữ liệu cập nhật không hợp lệ.');
    const { examId, title, durationMinutes, isPublic, settings, authorId } = body;
    if(typeof examId!=='string'||!examId.trim())return invalid('Thiếu mã đề thi hợp lệ.');
    if(title!==undefined&&(typeof title!=='string'||!title.trim())||
      durationMinutes!==undefined&&(!Number.isInteger(durationMinutes)||durationMinutes<1||durationMinutes>300)||
      isPublic!==undefined&&typeof isPublic!=='boolean'||
      authorId!==undefined&&(typeof authorId!=='string'||!authorId.trim()))
      return invalid('Kiểm tra tên đề, thời gian (1–300 phút), trạng thái công khai và người sở hữu.');
    const settingsIssue=examSettingsError(settings);
    if(settingsIssue)return invalid(settingsIssue);

    const { examService } = await import('@/server/examService');
    const existing = await examService.getExam(examId);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy đề thi' }, { status: 404 });
    }

    if(body.editRevision!==undefined&&!validEditRevision(body.editRevision))return NextResponse.json({success:false,error:'Phiên bản chỉnh sửa không hợp lệ.'},{status:400});
    checkEditRevision(body.editRevision,existing);
    const mergedSettings=settings===undefined?existing.settings:mergeExamSettings(existing.settings,settings);
    const mergedIssue=settings===undefined?null:examSettingsError(mergedSettings);
    if(mergedIssue)return invalid(mergedIssue);
    if(authorId!==undefined && authorId!==existing.authorId &&
      !await prisma.user.findUnique({where:{id:authorId},select:{id:true}}))
      return invalid('Không tìm thấy tài khoản nhận quyền sở hữu đề thi.');
    const updated = {
      ...existing,
      title: title !== undefined ? title.trim() : existing.title,
      durationMinutes: durationMinutes ?? existing.durationMinutes,
      isPublic: isPublic ?? existing.isPublic,
      authorId: authorId ?? existing.authorId,
      settings: mergedSettings,
    };

    if(existing.isPublic===false&&updated.isPublic===true){
      const issue=examPublicationError(updated);if(issue)return invalid(issue);
    }
    await examService.saveExam(updated, {durable:true,expected:existing,authority:{actorId:auth!.userId,adminOnly:true,session:auth!}});
    return NextResponse.json({
      success: true,
      message: 'Cập nhật thông tin đề thi thành công',
      exam: updated,
    });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    if(err instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:err.code,error:err.message},{status:403});
    if (err instanceof ExamEditConflict) return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:err.message},{status:409});
    return unavailable();
  }
}

/**
 * PATCH /api/admin/exams
 * Toggles an exam's visibility (public/private)
 */
export async function PATCH(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const body=await req.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body)||
      typeof body.examId!=='string'||!body.examId.trim()||typeof body.isPublic!=='boolean'||
      body.editRevision!==undefined&&!validEditRevision(body.editRevision))
      return NextResponse.json({success:false,error:'Dữ liệu hoặc phiên bản xác nhận không hợp lệ.'},{status:400});
    const {examId,isPublic,editRevision}=body;
    const updated=await updateExamVisibility([examId],isPublic,editRevision===undefined?undefined:[{id:examId,revision:editRevision}],{actorId:auth!.userId,adminOnly:true,session:auth!});
    if(!updated.count)return NextResponse.json({success:false,error:'Không tìm thấy đề thi'},{status:404});
    return NextResponse.json({success:true,exam:updated.exam});
  } catch (err: any) {
    const authFailure=authErrorResponse(err);
    if(authFailure)return authFailure;
    if(err instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:err.code,error:err.message},{status:403});
    if(err instanceof InvalidExamPublication)return NextResponse.json({success:false,error:err.message},{status:400});
    if(err instanceof ExamEditConflict)return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Đề đã thay đổi. Hãy tải lại danh sách trước khi đổi trạng thái.'},{status:409});
    return unavailable();
  }
}

/**
 * DELETE /api/admin/exams
 * Deletes an exam
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const { searchParams } = new URL(req.url);
    const examId = searchParams.get('examId');

    if (!examId) {
      return NextResponse.json(
        { success: false, error: 'Thiếu examId' },
        { status: 400 }
      );
    }



    const revision=req.headers.get('x-exam-edit-revision');
    if(revision!==null&&!validEditRevision(revision))return NextResponse.json({success:false,error:'Phiên bản xác nhận không hợp lệ.'},{status:400});
    const count = await deleteEmptyExams([examId],revision===null?undefined:{id:examId,revision},{actorId:auth!.userId,adminOnly:true,session:auth!});
    if (!count) return NextResponse.json({success:false,error:'Không tìm thấy đề thi'}, {status:404});
    return NextResponse.json({ success: true, message: 'Đã xóa đề thi thành công' });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    if(err instanceof ExamMutationForbidden)return NextResponse.json({success:false,code:err.code,error:err.message},{status:403});
    if (err instanceof ExamHasSubmissions) return NextResponse.json({success:false,error:examDeletionBlocked}, {status:409});
    if (err instanceof ExamHasAssignments) return NextResponse.json({success:false,code:'EXAM_HAS_ASSIGNMENTS',error:examAssignmentDeletionBlocked}, {status:409});
    if (err instanceof ExamEditConflict) return NextResponse.json({success:false,code:'EXAM_EDIT_CONFLICT',error:'Đề đã thay đổi kể từ lúc xác nhận. Tải lại danh sách và kiểm tra trước khi xóa.'},{status:409});
    return unavailable();
  }
}
