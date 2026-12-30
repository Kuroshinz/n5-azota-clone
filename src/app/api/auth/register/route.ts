import {denied} from '@/server/accessBans';
import {sessionResponse} from '@/server/sessionCookie';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { authService, isSovereignOwnerPhone } from '@/server/authService';
import { passwordIsSupported } from '@/server/recoveryCodes';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { fullName, phone, email, password, classroomRole } = body;
    if(classroomRole!==undefined&&classroomRole!=='teacher'&&classroomRole!=='student')return NextResponse.json({success:false,error:'Vai trò không hợp lệ.'},{status:400});

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return NextResponse.json({ success: false, error: 'Họ và tên tối thiểu 2 ký tự' }, { status: 400 });
    }

    if (!phone || typeof phone !== 'string' || phone.trim().length < 9) {
      return NextResponse.json({ success: false, error: 'Số điện thoại không hợp lệ' }, { status: 400 });
    }
    if (isSovereignOwnerPhone(phone)) {
      return NextResponse.json({ success: false, error: 'Không thể đăng ký với thông tin này' }, { status: 400 });
    }

    if (!passwordIsSupported(password)) {
      return NextResponse.json({ success: false, error: 'Mật khẩu tối thiểu 8 ký tự và tối đa 72 byte' }, { status: 400 });
    }

    if(await denied(req,{phone,email:typeof email==='string'?email:undefined}))return NextResponse.json({success:false,error:'Thông tin đăng ký hoặc địa chỉ mạng đang bị chặn.'},{status:403});
    const {user,token} = await authService.registerSession({ fullName, phone, email, password, ...(classroomRole?{classroomRole}:{}) });

    return sessionResponse(req,{success:true,user},token);
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: err.message || 'Lỗi đăng ký' }, { status: 400 });
  }
}
