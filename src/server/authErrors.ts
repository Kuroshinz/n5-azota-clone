import { NextResponse } from 'next/server';

export class AuthPersistenceError extends Error {
  constructor() {
    super('Chưa xác minh hoặc lưu được tài khoản. Vui lòng thử lại sau.');
    this.name = 'AuthPersistenceError';
  }
}

export class InvalidAuthSession extends Error {
  constructor() {
    super('Phiên đăng nhập không còn hợp lệ. Hãy lưu bài và đăng nhập lại.');
    this.name = 'InvalidAuthSession';
  }
}

export class PasswordChangeConflict extends Error {
  constructor() {
    super('Mật khẩu đã thay đổi trong một phiên khác. Vui lòng đăng nhập lại.');
    this.name = 'PasswordChangeConflict';
  }
}

export function authErrorResponse(error: unknown) {
  if (error instanceof PasswordChangeConflict) {
    return NextResponse.json({success:false,code:'PASSWORD_CHANGED',error:error.message},
      {status:409,headers:{'Cache-Control':'private, no-store'}});
  }
  if (!(error instanceof AuthPersistenceError || error instanceof InvalidAuthSession)) return null;
  const invalid = error instanceof InvalidAuthSession;
  return NextResponse.json({
    success: false, code: invalid ? 'AUTH_SESSION_INVALID' : 'AUTH_UNAVAILABLE', error: error.message,
  }, { status: invalid ? 401 : 503, headers: { 'Cache-Control': 'private, no-store' } });
}
