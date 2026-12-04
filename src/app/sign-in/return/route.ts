import { NextResponse, type NextRequest } from 'next/server';

import { EXPIRED_COOKIE_OPTIONS, RETURN_COOKIE, RETURN_COOKIE_OPTIONS, safeReturnPath } from '@/server/session-cookies';

import { SIGN_IN_PATH } from '../notice';

export const dynamic = 'force-dynamic';

/**
 * Where a visitor without a session cookie who opens a signed-in page is sent (Story 8.4): a Server Component cannot
 * set a cookie, so this keeps a safe `next` path for an hour in `__Host-gmshield-return` (or clears it when `next` is
 * `/` or unsafe) and answers 303 to the sign-in screen, with no notice: the visitor may never have signed in, so "Sua
 * sessão terminou." would be wrong. Signing in then lands on `next`. There is no session cookie to clear.
 */
export function GET(request: NextRequest): NextResponse {
  const next = safeReturnPath(request.nextUrl.searchParams.get('next'));
  const response = new NextResponse(null, { status: 303, headers: { Location: SIGN_IN_PATH, 'Cache-Control': 'no-store' } });
  if (next === '/') {
    response.cookies.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  } else {
    response.cookies.set(RETURN_COOKIE, next, RETURN_COOKIE_OPTIONS);
  }
  return response;
}
