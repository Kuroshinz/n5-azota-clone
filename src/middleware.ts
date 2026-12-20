import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(request.method)) {
    const origin = request.headers.get('origin');
    const site = request.headers.get('sec-fetch-site');
    const host = request.headers.get('host') || request.nextUrl.host;
    if (site === 'cross-site' || (origin && origin !== request.nextUrl.protocol + '//' + host)) {
      return NextResponse.json({ success: false, error: 'Nguồn yêu cầu không hợp lệ.' }, { status: 403 });
    }
  }

  // 1. Allow public auth routes, parsing APIs, static files, and internal Next.js assets
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/parser') || // allow PDF and document parser APIs
    pathname.startsWith('/exam/') || // allow public exam room & result pages via QR code / link
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/manifest') ||
    pathname.match(/\.(png|jpg|jpeg|gif|svg|ico|css|js|webp|woff|woff2|ttf|json|webmanifest)$/)
  ) {
    return NextResponse.next();
  }

  // 1b. Allow public APIs for exam room, taking tests, and viewing student results:
  // - GET /api/exams/:id (getting exam details to take test)
  // - POST /api/submissions (submitting exam answers)
  // - POST /api/submissions/recover (signed proof of an existing attempt, including guests)
  // - GET /api/submissions/:id (viewing student result report)
  if (
    (pathname === '/api/exams' && request.method === 'GET') ||
    (pathname.match(/^\/api\/exams\/[^/]+$/) && request.method === 'GET') ||
    (pathname.match(/^\/api\/exams\/[^/]+\/leaderboard$/) && request.method === 'GET') ||
    (pathname.match(/^\/api\/exams\/[^/]+\/attempt$/) && request.method === 'POST') ||
    (pathname === '/api/submissions' && request.method === 'POST') ||
    (pathname === '/api/submissions/recover' && request.method === 'POST') ||
    (pathname.match(/^\/api\/submissions\/[^/]+$/) && request.method === 'GET')
  ) {
    return NextResponse.next();
  }

  // 2. Check authentication token in cookies and headers
  let token = request.cookies.get('azota_token')?.value;

  if (!token) {
    const cookieHeader = request.headers.get('cookie');
    if (cookieHeader && cookieHeader.includes('azota_token=')) {
      const match = cookieHeader.match(/azota_token=([^;]+)/);
      if (match) token = match[1];
    }
  }

  if (!token) {
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    }
  }

  if (!token) {
    // If API route: return 401 Unauthorized
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để thực hiện thao tác này' },
        { status: 401 }
      );
    }

    // If web page: redirect to /login with redirect return parameter
    const loginUrl = new URL('/login', request.url);
    const redirectTarget = pathname + request.nextUrl.search;
    if (redirectTarget !== '/') {
      loginUrl.searchParams.set('redirect', redirectTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();
  if (pathname.startsWith('/api/admin/') || pathname.startsWith('/admin')) {
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    response.headers.set('X-Content-Type-Options', 'nosniff');
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
