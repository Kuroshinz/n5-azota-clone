import { NextRequest, NextResponse } from 'next/server';

export async function POST(req:NextRequest) {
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
