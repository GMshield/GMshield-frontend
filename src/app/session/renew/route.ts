import { NextResponse, type NextRequest } from 'next/server';

import { errorText, translator } from '@/messages';
import { LANGUAGE_COOKIE, preferencesFor } from '@/preferences';
import { REQUEST_RATE, rateWaitOf } from '@/request-rate';
import { renewSession } from '@/server/accounts';
import { SESSION_COOKIE, endedPath, renewPath, safeReturnPath, sessionCookieFor, sessionFrom } from '@/server/session-cookies';

export const dynamic = 'force-dynamic';

function seeOther(path: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: path, 'Cache-Control': 'no-store' } });
}

/** Says how long to wait, with a link that tries again; a plain page, since a route has no other. */
function refused(request: NextRequest, next: string, wait: number): NextResponse {
  const { language } = preferencesFor({ language: request.cookies.get(LANGUAGE_COOKIE)?.value }, request.headers.get('accept-language'));
  const text = errorText({ category: 'limit', code: REQUEST_RATE, params: { retryAfterSeconds: wait } }, language);
  const retry = translator(language)('errorPage.retry');
  // `renewPath` encodes the path, so nothing of it can be read as HTML.
  const body = `<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"><title>GMshield</title></head><body><p>${text}</p><p><a href="${renewPath(next)}">${retry}</a></p></body></html>`;
  return new NextResponse(body, {
    status: 429,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': String(wait) },
  });
}

/**
 * Where a page goes when the backend answers `session.renewal_required` (the account's seal version rose,
 * Story 1.10): a Server Component cannot set a cookie, so this renews the token, sets the new cookie and
 * answers 303 back to `next`, which then loads with the new token. Any failure, a renewal that another
 * request won included, ends at `/sign-in/ended`, so the browser never goes round in a loop.
 * One refused for the request rate (Story 9.4) keeps the session and says when to try again.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const next = safeReturnPath(request.nextUrl.searchParams.get('next'));
  const session = sessionFrom(request.cookies.get(SESSION_COOKIE)?.value);
  if (session === null) {
    return seeOther(endedPath(next));
  }
  const result = await renewSession(session.token);
  const wait = result.ok ? null : rateWaitOf(result.problem);
  if (wait !== null) {
    return refused(request, next, wait);
  }
  if (!result.ok) {
    return seeOther(endedPath(next));
  }
  const cookie = sessionCookieFor(result.data);
  const response = seeOther(next);
  response.cookies.set(SESSION_COOKIE, cookie.value, cookie.options);
  return response;
}
