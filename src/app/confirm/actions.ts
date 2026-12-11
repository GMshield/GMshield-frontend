'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { homeWithNotice } from '@/app/sign-in/notice';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences, languageFrom, setPreferenceCookies } from '@/preferences';
import { confirmSignUp, endSession } from '@/server/accounts';
import { flash } from '@/server/flash';
import {
  EXPIRED_COOKIE_OPTIONS,
  PENDING_COOKIE,
  RETURN_COOKIE,
  SESSION_COOKIE,
  currentSessionToken,
  sessionCookieFor,
} from '@/server/session-cookies';

import { CONFIRMATION_TOKEN, type ConfirmFormState } from './form-state';

/** Where a confirmed visitor lands: the first entry of the shell. */
const SIGNED_IN_HOME = '/questions';
/** Longer than any password the backend accepts, so a cut never turns a wrong password into a right one. */
const PASSWORD_LIMIT = 1024;

/**
 * "Confirmar" on `/confirm` (Story 8.1): the link's token and the password chosen at sign-up go to the backend in a
 * JSON body. The right password makes the account active: any session this browser already had is ended first, the new
 * one's cookie is set, the pending sign-up's cookie is cleared, and the visitor lands on `/questions`. A wrong password comes back under the field and the link
 * stays usable. A malformed, unknown, expired or used link goes to the sign-in screen with
 * `request.confirmation_invalid`; a closed sign-up to `/sign-up`, which says so. The proxy and Next.js refuse a
 * cross-origin POST before this runs; nothing here logs the token or the password.
 */
export async function confirmSignUpAction(_previous: ConfirmFormState, form: FormData): Promise<ConfirmFormState> {
  const token = form.get('token');
  if (typeof token !== 'string' || !CONFIRMATION_TOKEN.test(token)) {
    redirect(homeWithNotice('request.confirmation_invalid'));
  }
  const typed = form.get('password');
  // The password is sent as typed: spaces at its ends are part of it.
  const password = typeof typed === 'string' ? typed.slice(0, PASSWORD_LIMIT) : '';
  const result = await confirmSignUp(token, password);
  if (result.ok) {
    const previous = await currentSessionToken();
    if (previous !== null) {
      // Whatever the backend answers, the session this browser had is over before the new one starts.
      await endSession(previous);
    }
    const jar = await cookies();
    const cookie = sessionCookieFor(result.data);
    jar.set(SESSION_COOKIE, cookie.value, cookie.options);
    // The account's stored language and theme replace the cookies (Story 8.4); one never chosen leaves its cookie.
    setPreferenceCookies(jar, result.data);
    jar.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    // The sign-up is done: nothing is left to send again (Story 8.1 part B).
    jar.set(PENDING_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    // Another account may have been signed in here: the shell's layout is rendered again for this one.
    revalidatePath('/', 'layout');
    // In the account's own language where it has one stored, else the one this browser shows.
    const spoken = languageFrom(result.data.language) ?? (await currentPreferences()).language;
    await flash('success', translator(spoken)('feedback.accountConfirmed'));
    redirect(SIGNED_IN_HOME);
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.sign_up_closed') {
    redirect('/sign-up');
  }
  if (code === 'request.confirmation_invalid') {
    redirect(homeWithNotice('request.confirmation_invalid'));
  }
  // A wrong password goes under the field; any other failure (the backend unavailable) above the form. Either way the
  // link is untouched and the visitor can try again.
  const { language } = await currentPreferences();
  return { error: errorText(result.problem, language), field: code === 'request.password_wrong' ? 'password' : null };
}
