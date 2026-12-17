import { authErrorResponse } from '@/server/authErrors';
import { submissionCode } from '@/utils/submissionCode';
import { visibleSettings } from '@/server/examPin';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { getAuthUser , isAdminOrOwner } from '@/server/authService';

function unavailable() {
  return NextResponse.json({ success: false, error: 'Chưa xác nhận được dữ liệu từ PostgreSQL. Hãy tải lại để kiểm tra.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * GET /api/admin/submissions
 * Returns submissions with search, proctoring filter, and pagination
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền truy cập' },
        { status: 403 }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const { searchParams } = new URL(req.url);
    const subDetailId = searchParams.get('id');
    if (subDetailId) {


      try {
        const record = await prisma.submission.findUnique({
          where: { id: subDetailId },
          include: {
            exam: true,
            user: { select: { id: true, fullName: true, phone: true, email: true } }
          }
        });
        if (!record) return NextResponse.json({ success: false, error: 'Bài làm không tồn tại' }, { status: 404 });

        let answers: any = {};
        let proctoringReport: any = { outScreenCount: 0, fullscreenExitCount: 0, events: [] };
        try { answers = JSON.parse(record.answersJson); } catch {}
        try { proctoringReport = JSON.parse(record.proctoringReportJson); } catch {}

        let examQuestions: any = [];
        let examSettings: any = {};
        try { examQuestions = JSON.parse(record.exam.questionsJson); } catch {}
        try { examSettings = JSON.parse(record.exam.settingsJson); } catch {}

        return NextResponse.json({
          success: true,
          submission: {
            id: record.id,
            examId: record.examId,
            studentName: record.studentName,
            studentPhone: record.studentPhone,
            score: record.score,
            totalScore: record.totalScore,
            submittedAt: record.submittedAt.toISOString(),
            answers,
            proctoringReport,
            user: record.user,
          },
          exam: {
            id: record.exam.id,
            title: record.exam.title,
            durationMinutes: record.exam.durationMinutes,
            totalQuestions: record.exam.totalQuestions,
            questions: examQuestions,
            settings: visibleSettings(examSettings),
          }
        });
      } catch { return unavailable(); }
    }

    const search = (searchParams.get('q') || '').toLowerCase().trim();
    const code = /^[a-z]{4}-[a-z]{4}$/.test(search) ? search.toUpperCase() : '';
    const query = code ? '' : search;
    const violationsOnly = searchParams.get('violations') === 'true';



    try {
      const records = await prisma.submission.findMany({
        where: query ? {
          OR: [
            { studentName: { contains: query, mode: 'insensitive' } },
            { studentPhone: { contains: query, mode: 'insensitive' } },
            { exam: { title: { contains: query, mode: 'insensitive' } } }
          ]
        } : undefined,
        orderBy: { submittedAt: 'desc' },
        include: {
          exam: {
            select: { id: true, title: true, durationMinutes: true }
          },
          user: {
            select: { id: true, fullName: true, phone: true }
          }
        }
      });

      const submissions = records.map(s => {
        let proctoringReport: any = { outScreenCount: 0, fullscreenExitCount: 0, events: [] };
        try {
          proctoringReport = JSON.parse(s.proctoringReportJson);
        } catch {}

        const hasViolation = (proctoringReport.outScreenCount || 0) > 0 || (proctoringReport.fullscreenExitCount || 0) > 0;

        return {
          id: s.id,
          examId: s.examId,
          studentName: s.studentName,
          studentPhone: s.studentPhone,
          score: s.score,
          totalScore: s.totalScore,
          submittedAt: s.submittedAt.toISOString(),
          examTitle: s.exam?.title || s.examId,
          hasViolation,
          proctoringReport,
        };
      }).filter(s => violationsOnly ? s.hasViolation : true);

      return NextResponse.json({ success: true, submissions:code ? submissions.filter(s=>submissionCode(s.id)===code) : submissions });
    } catch { return unavailable(); }
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return unavailable();
  }
}

/**
 * DELETE /api/admin/submissions
 * Deletes a submission
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }
    if (!isDatabaseConfigured) return unavailable();

    const { searchParams } = new URL(req.url);
    const submissionId = searchParams.get('id');

    if (!submissionId) {
      return NextResponse.json(
        { success: false, error: 'Thiếu submissionId' },
        { status: 400 }
      );
    }



    try {
      await prisma.submission.delete({
        where: { id: submissionId }
      });
      return NextResponse.json({ success: true, message: 'Đã xóa bài nộp thành công' });
    } catch { return unavailable(); }
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return unavailable();
  }
}
