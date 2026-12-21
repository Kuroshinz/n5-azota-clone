import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { authService, getAuthUser } from '@/server/authService';
import { passwordIsSupported } from '@/server/recoveryCodes';

export async function POST(req: NextRequest) {
  try {
    const payload = await getAuthUser(req);
    if (!payload) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để thực hiện thao tác này' },
        { status: 401 }
      );
    }

    const body = await req.json();
    if (!body.oldPassword) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng nhập mật khẩu hiện tại' },
        { status: 400 }
      );
    }
    if (!passwordIsSupported(body.newPassword)) {
      return NextResponse.json(
        { success: false, error: 'Mật khẩu mới phải có tối thiểu 8 ký tự và tối đa 72 byte' },
        { status: 400 }
      );
    }

    const {token}=await authService.changePassword(payload.userId, {
      oldPassword: body.oldPassword,
      newPassword: body.newPassword,
    },payload);

    const response=NextResponse.json({
      success: true, token,
      message: 'Đổi mật khẩu thành công. Vui lòng ghi nhớ mật khẩu mới của bạn.'
    },{headers:{'Cache-Control':'private, no-store'}});
    response.cookies.set('azota_token',token,{
      httpOnly:false,secure:req.nextUrl.protocol==='https:',sameSite:'lax',path:'/',maxAge:7*24*60*60
    });
    return response;
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json(
      { success: false, error: err.message || 'Đổi mật khẩu thất bại' },
      { status: 400 }
    );
  }
}
