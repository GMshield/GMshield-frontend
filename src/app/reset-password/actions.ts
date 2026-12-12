'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences, languageFrom, setPreferenceCookies } from '@/preferences';
import { endSession, resetPassword } from '@/server/accounts';
import { flash } from '@/server/flash';
import {
  EXPIRED_COOKIE_OPTIONS,
  PENDING_COOKIE,
  RETURN_COOKIE,
  SESSION_COOKIE,
  currentSessionToken,
  sessionCookieFor,
} from '@/server/session-cookies';

import { RECOVERY_TOKEN, type ResetPasswordFormState } from './form-state';

/** Where a visitor with a new password lands: the first entry of the shell, as after a confirmation. */
const SIGNED_IN_HOME = '/questions';
/** `/reset-password` without a token: the page that says the link is no longer valid. */
const INVALID_LINK = '/reset-password';
/** Longer than any password the backend accepts, so a cut never turns a refused password into an accepted one. */
const PASSWORD_LIMIT = 1024;
const PASSWORD_CODES: ReadonlySet<string> = new Set([
  'request.password_too_short',
  'request.password_too_long',
  'request.password_too_simple',
  'request.password_breached',
]);

/**
 * "Salvar senha" on `/reset-password` (Story 8.3): the link's token and the new password go to the backend in a JSON
 * body. Accepted, every session of the account has ended: the one this browser had is ended here too before the new
 * one's cookie is set, the return and pending sign-up cookies are cleared, and the visitor lands on `/questions`, as
 * after a confirmation. A password the rules refuse comes back under the field and the link stays usable. A malformed,
 * unknown, expired or used link goes to `/reset-password` without the token, which says so; a closed recovery goes to
 * `/forgot-password`, which says recovery is not open yet. The
 * proxy and Next.js refuse a cross-origin POST before this runs; nothing here logs the token or the password.
 */
export async function resetPasswordAction(_previous: ResetPasswordFormState, form: FormData): Promise<ResetPasswordFormState> {
  const token = form.get('token');
  if (typeof token !== 'string' || !RECOVERY_TOKEN.test(token)) {
    redirect(INVALID_LINK);
  }
  const typed = form.get('password');
  // The password is sent as typed: spaces at its ends are part of it.
  const password = typeof typed === 'string' ? typed.slice(0, PASSWORD_LIMIT) : '';
  const result = await resetPassword(token, password);
  if (result.ok) {
    const previous = await currentSessionToken();
    if (previous !== null) {
      // The backend ended it already when it was this account's; whatever it answers, it is over here too.
      await endSession(previous);
    }
    const jar = await cookies();
    const cookie = sessionCookieFor(result.data);
    jar.set(SESSION_COOKIE, cookie.value, cookie.options);
    // The account's stored language and theme replace the cookies (Story 8.4); one never chosen leaves its cookie.
    setPreferenceCookies(jar, result.data);
    jar.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    // An unconfirmed account is confirmed by the reset: nothing is left to send again.
    jar.set(PENDING_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    // Another account may have been signed in here: the shell's layout is rendered again for this one.
    revalidatePath('/', 'layout');
    // In the account's own language where it has one stored, else the one this browser shows.
    const spoken = languageFrom(result.data.language) ?? (await currentPreferences()).language;
    await flash('success', translator(spoken)('feedback.passwordChanged'));
    redirect(SIGNED_IN_HOME);
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.recovery_invalid') {
    redirect(INVALID_LINK);
  }
  if (code === 'request.sign_up_closed') {
    // `/forgot-password` says recovery is not open yet.
    redirect('/forgot-password');
  }
  // A refused password goes under the field; any other failure (the backend unavailable) above the form. Either way the
  // link is untouched and the visitor can try again.
  const { language } = await currentPreferences();
  return { error: errorText(result.problem, language), field: code !== null && PASSWORD_CODES.has(code) ? 'password' : null };
}
