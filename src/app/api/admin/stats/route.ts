import { readProctoringReport } from '@/server/proctoringPayload';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';

export async function GET(req: NextRequest) {
  try {
    if (!isAdminOrOwner(await getAuthUser(req))) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền truy cập trang quản trị' },
        { status: 403 }
      );
    }

    if (!isDatabaseConfigured) {
      return NextResponse.json({
        success: false,
        code: 'DATABASE_NOT_CONFIGURED',
        error: 'Bản triển khai chưa có cấu hình kết nối PostgreSQL.',
      }, { status: 503 });
    }

    const [totalUsers, totalExams, totalSubmissions, users, exams, submissions, reports] =
      await Promise.all([
        prisma.user.count(),
        prisma.exam.count(),
        prisma.submission.count(),
        prisma.user.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: { id: true, fullName: true, phone: true, email: true, role: true, createdAt: true },
        }),
        prisma.exam.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            isPublic: true,
            totalQuestions: true,
            durationMinutes: true,
            createdAt: true,
            author: { select: { fullName: true } },
          },
        }),
        prisma.submission.findMany({
          take: 5,
          orderBy: { submittedAt: 'desc' },
          select: {
            id: true,
            studentName: true,
            score: true,
            totalScore: true,
            submittedAt: true,
            exam: { select: { id: true, title: true } },
          },
        }),
        prisma.submission.findMany({ select: { proctoringReportJson: true } }),
      ]);

    const violationCount = reports.filter(({ proctoringReportJson }) => {
      try {
        const report = readProctoringReport(proctoringReportJson);
        return report?.outScreenCount > 0 || report?.fullscreenExitCount > 0;
      } catch {
        return false;
      }
    }).length;

    return NextResponse.json({
      success: true,
      stats: { totalUsers, totalExams, totalSubmissions, violationCount },
      recent: { users, exams, submissions },
    });
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    console.error('Admin statistics database query failed', {
      name: error instanceof Error ? error.name : 'UnknownError',
      code: error && typeof error === 'object' && 'code' in error ? error.code : undefined,
    });
    return NextResponse.json({
      success: false,
      code: 'DATABASE_QUERY_FAILED',
      error: 'Không đọc được thống kê từ PostgreSQL. Kiểm tra kết nối và nhật ký của bản triển khai.',
    }, { status: 503 });
  }
}
