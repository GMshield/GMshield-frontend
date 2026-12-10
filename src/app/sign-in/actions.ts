'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { errorText, problemFields } from '@/messages';
import { currentPreferences, setPreferenceCookies } from '@/preferences';
import { rateWaitOf } from '@/request-rate';
import { completeSignIn, endSession, passwordSignIn } from '@/server/accounts';
import { waitedFor } from '@/server/request-rate';
import {
  EXPIRED_COOKIE_OPTIONS,
  PENDING_COOKIE,
  PENDING_COOKIE_OPTIONS,
  RETURN_COOKIE,
  SESSION_COOKIE,
  SIGN_IN_COOKIE,
  currentSessionToken,
  currentSignInToken,
  pendingFrom,
  sessionCookieFor,
  signedInPath,
} from '@/server/session-cookies';
import { termsAfter, termsVersionOf } from '@/terms';

import type { PasswordSignInFormState, UsernameFormState } from './form-state';
import { SIGN_IN_PATH, homeWithNotice, homeWithProblem } from './notice';

/**
 * The Server Actions of sign-in (Story 1.9): the username step, password sign-in (Story 8.2) and sign-out. Starting
 * with Google is a plain form post to `./google/route.ts`. The proxy (src/proxy.ts) and Next.js both refuse a cross-origin POST before any
 * of them runs. Tokens go only into `__Host-` cookies and to the backend.
 */

/**
 * The username step: the backend creates the account (from contract 1.90.0 it creates no system or campaign: the
 * first-run guidance of Story 10.5 offers them) and a session, and the visitor lands on `/questions`, or where
 * an ended session left off (`__Host-gmshield-return`, then cleared). A taken or invalid username, or
 * unticked or outdated terms, come back to the form; an attempt that is over goes back to the sign-in screen.
 */
export async function completeSignInAction(_previous: UsernameFormState, form: FormData): Promise<UsernameFormState> {
  const jar = await cookies();
  const attemptToken = await currentSignInToken();
  if (attemptToken === null) {
    redirect(homeWithNotice('request.sign_in_expired'));
  }
  const typed = form.get('username');
  const username = typeof typed === 'string' ? typed.trim().slice(0, 64) : '';
  const termsAccepted = form.get('terms') === 'accepted';
  const termsVersion = termsVersionOf(form);
  // The interface's language is still sent; from contract 1.90.0 it names nothing (Story 10.5).
  const { language } = await currentPreferences();
  const result = await completeSignIn({ attemptToken, username, termsAccepted, termsVersion, language });
  if (result.ok) {
    const cookie = sessionCookieFor(result.data);
    const destination = signedInPath(jar.get(RETURN_COOKIE)?.value);
    jar.set(SESSION_COOKIE, cookie.value, cookie.options);
    // A new account has chosen nothing yet: its grant carries no preference, and the cookies stay (Story 8.4).
    setPreferenceCookies(jar, result.data);
    jar.set(SIGN_IN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    jar.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    redirect(destination);
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.sign_in_expired') {
    jar.set(SIGN_IN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    redirect(homeWithNotice('request.sign_in_expired'));
  }
  let field: UsernameFormState['field'] = null;
  if (code === 'request.terms_required' || code === 'request.terms_outdated') {
    field = 'terms';
  } else if (code === 'request.username_taken' || code === 'request.username_invalid') {
    field = 'username';
  }
  return { username, ...termsAfter(code, termsAccepted, termsVersion), error: errorText(result.problem, language), field };
}

/** Longer than any login or password the backend accepts, so a cut never turns a wrong value into a right one. */
const LOGIN_LIMIT = 320;
const PASSWORD_LIMIT = 1024;

/**
 * "Entrar" with a username or an address and a password on `/sign-in` (Story 8.2). The login and the password go to the
 * backend in a JSON body:
 *
 * - signed in: any session this browser already had is ended first, the new session's cookie is set, a pending sign-up's
 *   cookie is cleared, the shell's layout is rendered again, and the visitor goes where an ended session left off (`__Host-gmshield-return`, then cleared), or
 *   to `/questions`;
 * - the right password of an unconfirmed account: its pending goes into the cookie of "Enviar de novo" (Story 8.1 part
 *   B), and the visitor goes on to `/sign-up/sent`;
 * - a blocked account: the sign-in screen says so, with the contact address (`?signIn=request.account_blocked`, as after
 *   Google);
 * - a closed sign-up: back to `/sign-in`, which then has no password form;
 * - anything else (`request.credentials_wrong`, the one answer for every wrong case, or the backend unavailable): the
 *   message above the form, the login kept and the password typed again.
 *
 * The proxy and Next.js refuse a cross-origin POST before this runs; nothing here logs what was typed.
 */
export async function passwordSignInAction(_previous: PasswordSignInFormState, form: FormData): Promise<PasswordSignInFormState> {
  const typedLogin = form.get('login');
  const login = typeof typedLogin === 'string' ? typedLogin.trim().slice(0, LOGIN_LIMIT) : '';
  const typedPassword = form.get('password');
  // The password is sent as typed: spaces at its ends are part of it.
  const password = typeof typedPassword === 'string' ? typedPassword.slice(0, PASSWORD_LIMIT) : '';
  const { language } = await currentPreferences();
  const result = await passwordSignIn({ login, password, language });
  if (result.ok && result.data.outcome === 'signed_in' && result.data.session !== undefined) {
    const previous = await currentSessionToken();
    if (previous !== null) {
      // Whatever the backend answers, the session this browser had is over before the new one starts.
      await endSession(previous);
    }
    const jar = await cookies();
    const back = signedInPath(jar.get(RETURN_COOKIE)?.value);
    const cookie = sessionCookieFor(result.data.session);
    jar.set(SESSION_COOKIE, cookie.value, cookie.options);
    // The account's stored language and theme replace the cookies (Story 8.4); one never chosen leaves its cookie.
    setPreferenceCookies(jar, result.data.session);
    if (jar.get(RETURN_COOKIE) !== undefined) {
      jar.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    }
    // Signed in: nothing is left to send again (as after a confirmation).
    jar.set(PENDING_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    // Another account may have been signed in here: the shell's layout is rendered again for this one.
    revalidatePath('/', 'layout');
    redirect(back);
  }
  if (result.ok && result.data.outcome === 'unconfirmed') {
    const pending = pendingFrom(result.data.pending);
    const jar = await cookies();
    // Without a usable pending, none from an earlier sign-up is left behind: its button would mail another account.
    if (pending === null) {
      jar.set(PENDING_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    } else {
      jar.set(PENDING_COOKIE, pending, PENDING_COOKIE_OPTIONS);
    }
    redirect('/sign-up/sent');
  }
  const { code } = result.ok ? { code: null } : problemFields(result.problem);
  if (code === 'request.account_blocked') {
    redirect(homeWithProblem(result.ok ? null : result.problem));
  }
  if (code === 'request.sign_up_closed') {
    // Back at the sign-in screen with the reason, not with nothing (modernization pass, 2026-12-10).
    redirect(homeWithNotice('request.sign_up_closed'));
  }
  // An answer this frontend cannot read is shown as unexpected.
  return { login, error: errorText(result.ok ? null : result.problem, language) };
}

/** "Sair": the backend ends the session, the cookie goes, and the sign-in screen is next. */
export async function signOutAction(): Promise<void> {
  const token = await currentSessionToken();
  if (token !== null) {
    // Whatever the backend answers, this browser forgets the session.
    const ended = await endSession(token);
    const wait = ended.ok ? null : rateWaitOf(ended.problem);
    if (wait !== null && (await waitedFor(wait))) {
      // Refused for the request rate (Story 9.4): sent once more, so the session does not outlive its cookie.
      await endSession(token);
    }
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  if (jar.get(RETURN_COOKIE) !== undefined) {
    jar.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  }
  redirect(SIGN_IN_PATH);
}
