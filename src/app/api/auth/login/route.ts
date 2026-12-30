import {denied} from '@/server/accessBans';
import {sessionResponse} from '@/server/sessionCookie';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { authService } from '@/server/authService';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { identifier, password } = body;

    if (!identifier || typeof identifier !== 'string') {
      return NextResponse.json({ success: false, error: 'Vui lòng nhập Số điện thoại hoặc Email' }, { status: 400 });
    }

    if (!password || typeof password !== 'string') {
      return NextResponse.json({ success: false, error: 'Vui lòng nhập mật khẩu' }, { status: 400 });
    }

    const { user, token } = await authService.loginUser(identifier, password);

    if(user.role!=='OWNER' && await denied(req,{id:user.id}))return NextResponse.json({success:false,error:'Tài khoản hoặc địa chỉ mạng đang bị chặn. Hãy liên hệ quản trị viên.'},{status:403});
    return sessionResponse(req,{success:true,user},token);
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: err.message || 'Lỗi đăng nhập' }, { status: 400 });
  }
}
