import {accountIdentityConflict} from '@/server/accountIdentity';
import {withExamRead} from '@/server/examReadSnapshot';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/server/authService';
import { getRecoveryStatus, issueRecoveryCode, recoveryHeaders } from '@/server/recoveryCodes';

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401, headers: recoveryHeaders });
    const conflict=accountIdentityConflict(request,user.userId);
    if(conflict)return conflict;
    return NextResponse.json({ createdAt: await withExamRead(user,tx=>getRecoveryStatus(user.userId,tx)) }, { headers: recoveryHeaders });
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return NextResponse.json({ error: 'Chưa kiểm tra được trạng thái mã.' }, { status: 503, headers: recoveryHeaders });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401, headers: recoveryHeaders });
    const conflict=accountIdentityConflict(request,user.userId);
    if(conflict)return conflict;
    const body = await request.json().catch(() => null);
    if (typeof body?.currentPassword !== 'string' || !body.currentPassword || body.currentPassword.length > 512) {
      return NextResponse.json({ error: 'Nhập mật khẩu hiện tại.' }, { status: 400, headers: recoveryHeaders });
    }

    const code = await issueRecoveryCode(user.userId, body.currentPassword,user);
    if (!code) return NextResponse.json({ error: 'Không xác minh được mật khẩu hiện tại.' }, { status: 400, headers: recoveryHeaders });
    return NextResponse.json({ code }, { headers: recoveryHeaders });
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return NextResponse.json({ error: 'Chưa thể tạo mã dự phòng. Vui lòng thử lại sau.' }, { status: 503, headers: recoveryHeaders });
  }
}
