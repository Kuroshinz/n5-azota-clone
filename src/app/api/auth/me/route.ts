import {accountIdentityConflict} from '@/server/accountIdentity';
import {withExamRead} from '@/server/examReadSnapshot';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { authService, getAuthUser } from '@/server/authService';

export async function GET(req: NextRequest) {
  const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
  try {
    const payload = await getAuthUser(req);
    if (!payload) {
      return reply({ success: true, user: null });
    }

    const user=await withExamRead(payload,tx=>authService.getUserById(payload.userId,tx));
    return reply({success:true,user:user||null});
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return reply({success:false,error:'Chưa thể xác nhận thông tin tài khoản. Hãy thử lại.'},503);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const payload = await getAuthUser(req);
    if (!payload) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để thực hiện thao tác này' },
        { status: 401 }
      );
    }

    const conflict=accountIdentityConflict(req,payload.userId);
    if(conflict)return conflict;
    const body = await req.json();
    const updatedUser = await authService.updateProfile(payload.userId, {
      fullName: body.fullName,
      email: body.email,
    },payload);

    return NextResponse.json({ success: true, user: updatedUser },{headers:{'Cache-Control':'private, no-store'}});
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
