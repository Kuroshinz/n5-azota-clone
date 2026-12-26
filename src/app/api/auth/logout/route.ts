import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/server/authService';
import { accountIdentityConflict } from '@/server/accountIdentity';
import { authErrorResponse } from '@/server/authErrors';

export async function POST(req:NextRequest) {
  // A stale tab must not revoke a different account's current cookie.
  // An absent/expired session can still be cleared. Older API clients omit
  // the identity header and retain the original logout behavior.
  if (req.headers.has('x-zenox-expected-user')) {
    try {
      const actor = await getAuthUser(req);
      if (actor) {
        const conflict = accountIdentityConflict(req, actor.userId);
        if (conflict) return conflict;
      }
    } catch (error) {
      return authErrorResponse(error) ?? NextResponse.json(
        {success:false,error:'Chưa thể xác nhận phiên đăng nhập. Hãy thử lại.'},
        {status:503,headers:{'Cache-Control':'private, no-store'}},
      );
    }
  }
  const response = NextResponse.json({ success: true, message: 'Đăng xuất thành công' },{headers:{'Cache-Control':'private, no-store'}});
  response.cookies.set('azota_token', '', {
    httpOnly: true,
    secure:req.nextUrl.protocol==='https:',
    sameSite:'lax',
    maxAge:0,
    expires: new Date(0),
    path: '/'
  });
  return response;
}
