import 'server-only';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { renewSession } from '@/server/accounts';
import { flash } from '@/server/flash';
import { SESSION_COOKIE, endedPath, sessionCookieFor } from '@/server/session-cookies';

/**
 * Renews the session here, then goes to `path`. A redirect to `/session/renew` would not do: Next.js follows an action's
 * redirect on the server, so the renewal would run there and its cookie never reach the browser. A renewal another
 * request won goes on too: that request's answer carries the new cookie. An ended session goes through `/sign-in/ended`.
 */
export async function renewAndGo(token: string, path: string): Promise<never> {
  const renewed = await renewSession(token);
  if (renewed.ok) {
    const cookie = sessionCookieFor(renewed.data);
    (await cookies()).set(SESSION_COOKIE, cookie.value, cookie.options);
  } else if (problemFields(renewed.problem).code === 'session.required') {
    redirect(endedPath(path));
  }
  revalidatePath('/', 'layout');
  redirect(path);
}

/** Leaves for the sign-in or a renewal (with a notice that nothing changed) when a refusal is about the session. */
export async function leaveForSession(problem: unknown, token: string, path: string): Promise<void> {
  const { code } = problemFields(problem);
  if (code === 'session.required') {
    redirect(endedPath(path));
  }
  if (code === 'session.renewal_required') {
    const { language } = await currentPreferences();
    await flash('warning', translator(language)('feedback.accountNotChanged'));
    await renewAndGo(token, path);
  }
}
