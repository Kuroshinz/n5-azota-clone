import { NextRequest, NextResponse } from 'next/server';

/** Browser first-party callers explicitly select a cookie-only credential.
 * Older explicit API clients retain bearer-token response compatibility. */
export function sessionResponse(req: NextRequest, body: Record<string,unknown>, token: string): NextResponse {
  const cookieOnly=req.headers.get('x-zenox-cookie-session')==='1';
  const response=NextResponse.json({...body,...(cookieOnly?{}:{token})},{headers:{'Cache-Control':'private, no-store'}});
  response.cookies.set('azota_token', token,{
    httpOnly:true,secure:req.nextUrl.protocol==='https:',sameSite:'lax',path:'/',maxAge:7*24*60*60,
  });
  return response;
}
