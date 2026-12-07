import 'server-only';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { endSession } from '@/server/accounts';
import { EXPIRED_COOKIE_OPTIONS, RETURN_COOKIE, RETURN_COOKIE_OPTIONS, SESSION_COOKIE, currentSessionToken, safeReturnPath } from '@/server/session-cookies';

import { homeWithNotice } from './notice';

/**
 * How long the way back is kept (Story 8.7): the backend's freshness window (10 minutes), so an abandoned re-sign-in
 * never sends a later sign-in in this browser there.
 */
const RETURN_AGE = 10 * 60;

/**
 * A fresh sign-in for an account deletion, one's own (Story 8.7) or an administrator's (Story 9.7): it ends the backend
 * session (whatever it answers), expires the session cookie, keeps `path` in the return cookie and opens the sign-in
 * screen with its notice. A password or Google sign-in then lands on `path`.
 */
export async function signInAgainFor(path: string): Promise<never> {
  const token = await currentSessionToken();
  if (token !== null) {
    // Whatever the backend answers, this browser forgets the session.
    await endSession(token);
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  jar.set(RETURN_COOKIE, safeReturnPath(path), { ...RETURN_COOKIE_OPTIONS, maxAge: RETURN_AGE });
  redirect(homeWithNotice('session.reauthentication_required'));
}
