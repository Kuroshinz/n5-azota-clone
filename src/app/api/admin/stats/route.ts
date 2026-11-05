import { NextRequest, NextResponse } from 'next/server';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { getAuthUser, isAdminOrOwner, getLocalUsers } from '@/server/authService';
import { listExams as listLocalExams, getSubmissions as getLocalSubmissions } from '@/storage/examStorage';

/**
 * GET /api/admin/stats
 * Returns overall statistics for the system dashboard (resilient to database hiccups, relations, and missing tables)
 */
export async function GET(req: NextRequest) {
  try {
    const auth = getAuthUser(req);
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền truy cập trang quản trị' },
        { status: 403 }
      );
    }

    const localUsers = getLocalUsers();
    const localExams = listLocalExams();
    const localSubs = getLocalSubmissions();

    let totalUsers = localUsers.length;
    let totalExams = localExams.length;
    let totalSubmissions = localSubs.length;
    let recentUsers: any[] = localUsers.slice(0, 5);
    let recentExams: any[] = localExams.slice(0, 5).map(e => ({
      ...e,
      author: { fullName: 'Giáo viên' }
    }));
    let recentSubmissions: any[] = localSubs.slice(0, 5);
    let violationCount = 0;

    localSubs.forEach(s => {
      if ((s.proctoringReport?.outScreenCount || 0) > 0 || (s.proctoringReport?.fullscreenExitCount || 0) > 0) {
        violationCount++;
      }
    });

    if (isDatabaseConfigured) {
      // 1. Total users count & recent users (isolated query)
      try {
        const dbUserCount = await prisma.user.count();
        totalUsers = Math.max(dbUserCount, localUsers.length);
        const dbUsers = await prisma.user.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: { id: true, fullName: true, phone: true, email: true, role: true, createdAt: true }
        });
        if (dbUsers && dbUsers.length > 0) {
          recentUsers = dbUsers;
        }
      } catch (err: any) {
        console.warn('Prisma user query in stats warning:', err.message);
      }

      // 2. Total exams count & recent exams (isolated query)
      try {
        const dbExamCount = await prisma.exam.count();
        if (dbExamCount > 0) {
          totalExams = dbExamCount;
        }
        const dbExams = await prisma.exam.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            isPublic: true,
            totalQuestions: true,
            durationMinutes: true,
            createdAt: true,
            author: { select: { fullName: true } }
          }
        });
        if (dbExams && dbExams.length > 0) {
          recentExams = dbExams;
        }
      } catch (err: any) {
        console.warn('Prisma exam query in stats warning:', err.message);
      }

      // 3. Total submissions count & recent submissions (isolated query)
      try {
        const dbSubCount = await prisma.submission.count();
        if (dbSubCount > 0) {
          totalSubmissions = dbSubCount;
        }
        const dbSubs = await prisma.submission.findMany({
          take: 5,
          orderBy: { submittedAt: 'desc' },
          select: {
            id: true,
            studentName: true,
            score: true,
            totalScore: true,
            submittedAt: true,
            exam: { select: { id: true, title: true } }
          }
        });
        if (dbSubs && dbSubs.length > 0) {
          recentSubmissions = dbSubs;
        }
      } catch (err: any) {
        console.warn('Prisma submission query in stats warning:', err.message);
      }

      // 4. Violation count
      try {
        const submissions = await prisma.submission.findMany({
          select: { proctoringReportJson: true }
        });
        let dbViolations = 0;
        submissions.forEach(s => {
          try {
            if (s.proctoringReportJson) {
              const parsed = JSON.parse(s.proctoringReportJson);
              if ((parsed.outScreenCount || 0) > 0 || (parsed.fullscreenExitCount || 0) > 0) {
                dbViolations++;
              }
            }
          } catch {}
        });
        violationCount = Math.max(violationCount, dbViolations);
      } catch (err: any) {
        console.warn('Prisma violation count in stats warning:', err.message);
      }
    }

    return NextResponse.json({
      success: true,
      stats: {
        totalUsers,
        totalExams,
        totalSubmissions,
        violationCount,
      },
      recent: {
        users: recentUsers,
        exams: recentExams,
        submissions: recentSubmissions
      }
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
