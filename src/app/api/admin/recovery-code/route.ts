import {accountIdentityConflict} from '@/server/accountIdentity';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, isOwner } from '@/server/authService';
import { issueOwnerRecoveryCode, recoveryHeaders } from '@/server/recoveryCodes';

export async function POST(request: NextRequest) {
  try {
    const owner = await getAuthUser(request);
    const actorConflict=owner&&accountIdentityConflict(request,owner.userId);
    if(actorConflict)return actorConflict;
    if (!owner || !isOwner(owner)) {
      return NextResponse.json({ error: 'Chỉ Owner được cấp mã cho tài khoản khác.' }, { status: 403, headers: recoveryHeaders });
    }

    const body = await request.json().catch(() => null);
    if (typeof body?.targetId !== 'string' || !body.targetId || body.targetId.length > 128 ||
        typeof body?.currentPassword !== 'string' || !body.currentPassword || body.currentPassword.length > 512) {
      return NextResponse.json({ error: 'Chọn tài khoản và nhập mật khẩu hiện tại của Owner.' }, { status: 400, headers: recoveryHeaders });
    }

    const issued = await issueOwnerRecoveryCode(owner.userId, body.targetId, body.currentPassword,owner);
    if (!issued) {
      return NextResponse.json({ error: 'Không xác minh được Owner hoặc tài khoản này không thể nhận mã.' }, { status: 403, headers: recoveryHeaders });
    }
    console.info('Owner issued account recovery code', { ownerId: owner.userId, targetId: body.targetId });
    return NextResponse.json(issued, { headers: recoveryHeaders });
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return NextResponse.json({ error: 'Chưa cấp được mã. Vui lòng thử lại sau.' }, { status: 503, headers: recoveryHeaders });
  }
}
