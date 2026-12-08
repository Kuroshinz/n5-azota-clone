import { NextRequest, NextResponse } from 'next/server';
import { passwordIsSupported, recoverPassword, recoveryHeaders, validRecoveryCode } from '@/server/recoveryCodes';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (body?.action === 'request_otp') {
    return NextResponse.json({
      success: false,
      error: 'Hãy dùng mã dự phòng đã tải từ Cài đặt.',
    }, { status: 410, headers: recoveryHeaders });
  }

  const { recoveryCode, newPassword } = body ?? {};
  const suppliedPhone = body?.phone ?? body?.identifier;
  const phone = typeof suppliedPhone === 'string' ? suppliedPhone.trim() : '';
  if (phone.length > 32 || !/^\+?[0-9]{9,15}$/.test(phone.replace(/[ .()-]/g, '')) ||
      typeof recoveryCode !== 'string' || recoveryCode.length > 64 || !validRecoveryCode(recoveryCode) ||
      !passwordIsSupported(newPassword)) {
    return NextResponse.json({
      success: false,
      error: 'Nhập số điện thoại đã đăng ký, mã dự phòng dùng một lần và mật khẩu mới (tối thiểu 8 ký tự, tối đa 72 byte).',
    }, { status: 400, headers: recoveryHeaders });
  }

  try {
    const recovered = await recoverPassword(phone, recoveryCode, newPassword);
    if (!recovered) return NextResponse.json({
      success: false,
      error: 'Số điện thoại hoặc mã dự phòng không hợp lệ, hoặc mã đã được sử dụng.',
    }, { status: 400, headers: recoveryHeaders });
    return NextResponse.json({ success: true }, { headers: recoveryHeaders });
  } catch {
    return NextResponse.json({
      success: false,
      error: 'Chưa thể khôi phục tài khoản. Vui lòng thử lại sau.',
    }, { status: 503, headers: recoveryHeaders });
  }
}
