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

  const { identifier, recoveryCode, newPassword } = body ?? {};
  if (typeof identifier !== 'string' || !identifier.trim() || identifier.length > 254 ||
      typeof recoveryCode !== 'string' || recoveryCode.length > 64 || !validRecoveryCode(recoveryCode) ||
      !passwordIsSupported(newPassword)) {
    return NextResponse.json({
      success: false,
      error: 'Kiểm tra tài khoản, mã dự phòng và mật khẩu mới (tối thiểu 8 ký tự, tối đa 72 byte).',
    }, { status: 400, headers: recoveryHeaders });
  }

  try {
    const recovered = await recoverPassword(identifier, recoveryCode, newPassword);
    if (!recovered) return NextResponse.json({
      success: false,
      error: 'Mã dự phòng không hợp lệ hoặc đã được sử dụng.',
    }, { status: 400, headers: recoveryHeaders });
    return NextResponse.json({ success: true }, { headers: recoveryHeaders });
  } catch {
    return NextResponse.json({
      success: false,
      error: 'Chưa thể khôi phục tài khoản. Vui lòng thử lại sau.',
    }, { status: 503, headers: recoveryHeaders });
  }
}
