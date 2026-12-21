import {NextRequest,NextResponse} from 'next/server';

// Optional for older API integrations; teacher workspace binds reads/writes to the
// authenticated account that opened its draft, never to a local token.
export function editorIdentityConflict(request: NextRequest, actual: string | null, allowGuest=false) {
  const expected=request.headers.get('x-zenox-expected-user');
  if(expected===null || expected===actual || allowGuest&&expected===''&&actual===null)return null;
  return NextResponse.json({success:false,code:'EXAM_EDITOR_IDENTITY_CHANGED',
    error:'Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản đã mở đề.'},
    {status:409,headers:{'Cache-Control':'private, no-store'}});
}
