import { NextResponse, type NextRequest } from 'next/server';

import { homeWithNotice, signInNoticeFor } from '@/app/sign-in/notice';
import { problemFields } from '@/messages';
import { LANGUAGE_COOKIE, preferencesFor, setPreferenceCookies } from '@/preferences';
import { finishGoogleSignIn } from '@/server/accounts';
import {
  EXPIRED_COOKIE_OPTIONS,
  RETURN_COOKIE,
  SESSION_COOKIE,
  SIGN_IN_COOKIE,
  safeReturnPath,
  sessionCookieFor,
  tokenFrom,
} from '@/server/session-cookies';

export const dynamic = 'force-dynamic';

/** A 303 to a path of this site, relative, so it never depends on the host the request named. */
function seeOther(path: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: path, 'Cache-Control': 'no-store' } });
}

const PARAMETER_LIMIT = 2048;

function parameter(request: NextRequest, name: string): string | undefined {
  const value = request.nextUrl.searchParams.get(name);
  return value === null ? undefined : value.slice(0, PARAMETER_LIMIT);
}

/**
 * Google's redirect after sign-in (a top-level GET, so the `SameSite=Lax` attempt cookie comes along; the
 * proxy refuses only state-changing methods from elsewhere). It relays the state, the code or Google's
 * error, with the attempt token of the cookie, to the backend, which alone talks to Google:
 *
 * - a known account: the session cookie is set and the visitor lands signed in on `/`, or where an ended
 *   session left off (`__Host-gmshield-return`, then cleared);
 * - a first sign-in: on to the username step, keeping the attempt cookie;
 * - anything else: back to the sign-in screen with its message, the attempt cookie cleared.
 *
 * Signed in, the account's stored language and theme replace the cookies (Story 8.4). The visitor's preference language goes along: when the sign-in reaches a password account at the same address, the
 * backend mails its notice in it (Story 8.2 part B).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const attemptToken = tokenFrom(request.cookies.get(SIGN_IN_COOKIE)?.value);
  if (attemptToken === null) {
    const response = seeOther(homeWithNotice('request.sign_in_expired'));
    response.cookies.set(SIGN_IN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    return response;
  }
  const { language } = preferencesFor({ language: request.cookies.get(LANGUAGE_COOKIE)?.value }, request.headers.get('accept-language'));
  const result = await finishGoogleSignIn({
    attemptToken,
    state: parameter(request, 'state'),
    code: parameter(request, 'code'),
    error: parameter(request, 'error'),
    language,
  });
  if (result.ok && result.data.outcome === 'username_required') {
    return seeOther('/sign-in/username');
  }
  let response: NextResponse;
  if (result.ok && result.data.outcome === 'signed_in' && result.data.session !== undefined) {
    response = seeOther(safeReturnPath(request.cookies.get(RETURN_COOKIE)?.value));
    const cookie = sessionCookieFor(result.data.session);
    response.cookies.set(SESSION_COOKIE, cookie.value, cookie.options);
    // The account's stored language and theme replace the cookies (Story 8.4); one never chosen leaves its cookie.
    setPreferenceCookies(response.cookies, result.data.session);
    response.cookies.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  } else {
    response = seeOther(homeWithNotice(signInNoticeFor(result.ok ? null : problemFields(result.problem).code)));
  }
  response.cookies.set(SIGN_IN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  return response;
}
