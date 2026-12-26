import {accountIdentityConflict} from '@/server/accountIdentity';
import {withAdminRead,adminReadFailure} from '@/server/adminReadAuthority';
import {lockSessionActor} from '@/server/sessionAuthority';
import { authErrorResponse } from '@/server/authErrors';
import { safeJSON, visibleSettings } from '@/server/examPin';
import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { getAuthUser, getLocalUsers , isAdminOrOwner , isOwner } from '@/server/authService';
import {
  listExams as listLocalExams,
  getSubmissions as getLocalSubmissions
} from '@/storage/examStorage';

const privateHeaders={'Cache-Control':'private, no-store'};
const healthUnavailable=()=>NextResponse.json({success:false,error:'Chưa xác nhận được dữ liệu từ PostgreSQL.',system:{databaseStatus:'unavailable'}},{status:503,headers:privateHeaders});

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!auth || !isAdminOrOwner(auth)) {
      return NextResponse.json({ success: false, error: 'Bạn không có quyền truy cập' }, { status: 403,headers:privateHeaders });
    }

    let usersCount = 0;
    let examsCount = 0;
    let submissionsCount = 0;
    let recentUsers: any[] = [];
    let recentExams: any[] = [];
    let recentSubs: any[] = [];

    if (!isDatabaseConfigured && process.env.NODE_ENV === 'production') return healthUnavailable();
    if (isDatabaseConfigured) {
      [usersCount, examsCount, submissionsCount, recentUsers, recentExams, recentSubs] = await withAdminRead(auth,tx=>Promise.all([
        tx.user.count(),
        tx.exam.count(),
        tx.submission.count(),
        tx.user.findMany({ take: 6, orderBy: { createdAt: 'desc' }, select: { id: true, fullName: true, role: true, createdAt: true } }),
        tx.exam.findMany({ take: 6, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, createdAt: true } }),
        tx.submission.findMany({ take: 6, orderBy: { submittedAt: 'desc' }, select: { id: true, studentName: true, score: true, submittedAt: true } }),
      ]));
    } else {
      const u = getLocalUsers();
      const e = listLocalExams();
      const s = getLocalSubmissions();
      usersCount = u.length;
      examsCount = e.length;
      submissionsCount = s.length;
      recentUsers = u.slice(0, 6);
      recentExams = e.slice(0, 6);
      recentSubs = s.slice(0, 6);
    }

    // Build unified system activity timeline
    const activities: any[] = [];
    recentUsers.forEach(u => {
      activities.push({
        id: `user-${u.id}`,
        type: 'user_registered',
        title: 'Tài khoản mới đăng ký',
        description: `Người dùng "${u.fullName}" (${u.role === 'ADMIN' ? 'Quản trị viên' : u.role === 'TEACHER' ? 'Giáo viên' : 'Học sinh'}) đã tham gia hệ thống`,
        timestamp: u.createdAt || new Date().toISOString(),
        badgeColor: 'blue',
      });
    });

    recentExams.forEach(e => {
      activities.push({
        id: `exam-${e.id}`,
        type: 'exam_created',
        title: 'Đề thi mới được khởi tạo',
        description: `Đề thi "${e.title}" đã được lưu trữ và sẵn sàng khảo thí`,
        timestamp: e.createdAt || new Date().toISOString(),
        badgeColor: 'purple',
      });
    });

    recentSubs.forEach(s => {
      activities.push({
        id: `sub-${s.id}`,
        type: 'submission_completed',
        title: 'Thí sinh nộp bài thi',
        description: `Thí sinh "${s.studentName}" đã nộp bài làm với điểm số: ${s.score} điểm`,
        timestamp: s.submittedAt || new Date().toISOString(),
        badgeColor: 'emerald',
      });
    });

    // Sort by newest first
    activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return NextResponse.json({
      success: true,
      system: {
        databaseConfigured: isDatabaseConfigured,
        databaseStatus: isDatabaseConfigured ? 'confirmed' : 'local-demo',
        databaseType: isDatabaseConfigured ? 'PostgreSQL' : 'In-Memory (Local Dev)',
        nodeVersion: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        serverTime: new Date().toISOString(),
        memoryUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      },
      counts: {
        users: usersCount,
        exams: examsCount,
        submissions: submissionsCount,
      },
      activityLogs: activities.slice(0, 15),
    },{headers:privateHeaders});
  } catch (error) {
    const authFailure = adminReadFailure(error);
    if (authFailure) return authFailure;
    return healthUnavailable();
  }
}

class OwnerExportForbidden extends Error {}

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUser(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json({ success: false, error: 'Bạn không có quyền truy cập' }, { status: 403 });
    }

    // Sovereign Authority Check: Only OWNER can execute system maintenance, backup restore, or purge
    if (!isOwner(auth)) {
      return NextResponse.json({
        success: false,
        error: 'Chỉ duy nhất Chủ sở hữu (OWNER) mới có toàn quyền thực hiện các thao tác bảo trì và khôi phục hệ thống'
      }, { status: 403 });
    }

    const raw = await req.text();
    let body: any = {};
    if (raw.trim()) {
      try { body = JSON.parse(raw); }
      catch { return NextResponse.json({success:false,error:'Dữ liệu yêu cầu không hợp lệ.'},{status:400}); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({success:false,error:'Dữ liệu yêu cầu không hợp lệ.'},{status:400});
    }

    // The legacy JSON export was not a restorable backup: credentials and PINs
    // are deliberately omitted, submission restore wrote only to memory, and
    // existing rows could be overwritten. Refuse old clients until a verified
    // isolated restore workflow is available.
    if (body.action === 'restore') {
      return NextResponse.json({success:false,error:'Tạm khóa khôi phục JSON để bảo vệ dữ liệu hiện có. Tệp xuất dữ liệu không phải bản sao lưu có thể khôi phục.'},
        {status:409,headers:{'Cache-Control':'private, no-store'}});
    }

    // Historic test runs were never marked reliably. A student's name or score
    // cannot distinguish a real submission from a test. Fail closed, including
    // requests made by older cached admin clients.
    if (body.action === 'cleanup_test') {
      return NextResponse.json({
        success: false,
        error: 'Đã tắt dọn dẹp tự động để bảo vệ bài nộp thật. Hãy kiểm tra và chọn từng bài nộp cần xóa trong mục Bài nộp.',
      }, { status: 409 });
    }

    // The legacy action performed no cache invalidation. Never report fake success.
    if (body.action === 'clear_cache') {
      return NextResponse.json({success:false,error:'Không hỗ trợ xóa cache toàn hệ thống. Hãy tải lại thông tin hệ thống.'},{status:409,headers:privateHeaders});
    }

    // Legacy callers used an empty body; new callers explicitly request export.
    if (body.action !== undefined && body.action !== 'export') {
      return NextResponse.json({success:false,error:'Thao tác không hợp lệ.'},{status:400});
    }
    if (!isDatabaseConfigured && process.env.NODE_ENV === 'production') throw new Error('Database unavailable');
    let users: any[];
    let exams: any[];
    let submissions: any[];
    if (isDatabaseConfigured) {
      // Read one consistent PostgreSQL snapshot rather than mixing records
      // from queries that may have observed different concurrent edits.
      [users, exams, submissions] = await prisma.$transaction(async tx => {
        // Hold current Owner authority through the consistent export snapshot.
        // A concurrent reset/demotion wins or serialization fails closed.
        const actor=await lockSessionActor(tx,auth!);
        if(!isOwner(actor))throw new OwnerExportForbidden();
        return Promise.all([
          tx.user.findMany({select:{id:true,fullName:true,phone:true,email:true,role:true,createdAt:true}}),
          tx.exam.findMany(),
          tx.submission.findMany(),
        ]);
      }, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
    } else {
      users = getLocalUsers();
      exams = listLocalExams();
      submissions = getLocalSubmissions();
    }
    return NextResponse.json({
      success:true,
      format:'zenox-data-export-v1',
      source:isDatabaseConfigured ? 'postgresql' : 'local-demo',
      restorable:false,
      exportedAt:new Date().toISOString(),
      backup:{
        users,
        exams:exams.map(({settingsJson,settings,...ex})=>({
          ...ex,...(settingsJson ? {settingsJson:safeJSON(settingsJson)} : {}),
          ...(settings ? {settings:visibleSettings(settings)} : {}),
        })),
        submissions,
      },
    },{headers:{'Cache-Control':'private, no-store'}});
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    if(error instanceof OwnerExportForbidden)return NextResponse.json({success:false,error:'Quyền Owner đã thay đổi. Không tạo tệp xuất dữ liệu.'},{status:403,headers:privateHeaders});
    return NextResponse.json({success:false,error:'Chưa xác nhận được dữ liệu từ PostgreSQL. Không tạo tệp xuất không đầy đủ.'},
      {status:503,headers:{'Cache-Control':'private, no-store'}});
  }
}
