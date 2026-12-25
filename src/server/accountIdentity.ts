import {NextRequest,NextResponse} from 'next/server';

// Optional for older API integrations. Browser settings are bound to the
// authenticated account that opened the form, not merely the current cookie.
export function accountIdentityConflict(request:NextRequest,actual:string) {
  const expected=request.headers.get('x-zenox-expected-user');
  if(expected===null||expected===actual)return null;
  return NextResponse.json({success:false,code:'ACCOUNT_IDENTITY_CHANGED',
    error:'Phiên đăng nhập đã thay đổi. Hãy tải lại với đúng tài khoản.'},
    {status:409,headers:{'Cache-Control':'private, no-store'}});
}
