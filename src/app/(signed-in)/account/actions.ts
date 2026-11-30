'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences, languageFrom, setPreferenceCookies } from '@/preferences';
import { changePassword } from '@/server/accounts';
import { flash } from '@/server/flash';
import { SESSION_COOKIE, currentSessionToken, endedPath, renewPath, sessionCookieFor } from '@/server/session-cookies';

import type { ChangePasswordFormState } from './form-state';

const ACCOUNT_PATH = '/account';
/** Longer than any password the backend accepts, so a cut never turns a refused password into an accepted one. */
const PASSWORD_LIMIT = 1024;
const NEW_PASSWORD_CODES: ReadonlySet<string> = new Set([
  'request.password_too_short',
  'request.password_too_long',
  'request.password_breached',
]);

function password(form: FormData, name: string): string {
  const typed = form.get(name);
  // A password is sent as typed: spaces at its ends are part of it.
  return typeof typed === 'string' ? typed.slice(0, PASSWORD_LIMIT) : '';
}

/**
 * "Salvar senha" on `/account` (Story 8.4): the current and the new password go to the backend in a JSON body, with the
 * interface's language for the notice mail. Accepted, every session of the account has ended and a new one is granted:
 * its cookie replaces this browser's (with the account's stored language and theme), the shell's layout is rendered
 * again, a toast says "Senha alterada" and the visitor stays on `/account`. A new password the rules refuse comes back
 * under its field, a wrong current password under its own; a Google-only account (`request.password_not_set`) or any
 * other failure above the form. An ended session goes through `/sign-in/ended`, a risen seal version through
 * `/session/renew`, both back to `/account`. The proxy and Next.js refuse a cross-origin POST before this runs; nothing
 * here logs a password.
 */
export async function changePasswordAction(_previous: ChangePasswordFormState, form: FormData): Promise<ChangePasswordFormState> {
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(ACCOUNT_PATH));
  }
  const { language } = await currentPreferences();
  const result = await changePassword(token, {
    currentPassword: password(form, 'currentPassword'),
    newPassword: password(form, 'newPassword'),
    language,
  });
  if (result.ok) {
    const jar = await cookies();
    const cookie = sessionCookieFor(result.data);
    jar.set(SESSION_COOKIE, cookie.value, cookie.options);
    setPreferenceCookies(jar, result.data);
    // In the account's stored language when the grant brought one: the page that follows is rendered in it.
    await flash('success', translator(languageFrom(result.data.language) ?? language)('account.passwordChanged'));
    revalidatePath('/', 'layout');
    redirect(ACCOUNT_PATH);
  }
  const { code } = problemFields(result.problem);
  if (code === 'session.required') {
    redirect(endedPath(ACCOUNT_PATH));
  }
  if (code === 'session.renewal_required') {
    redirect(renewPath(ACCOUNT_PATH));
  }
  let field: ChangePasswordFormState['field'] = null;
  if (code === 'request.current_password_wrong') {
    field = 'current';
  } else if (code !== null && NEW_PASSWORD_CODES.has(code)) {
    field = 'new';
  }
  return { error: errorText(result.problem, language), field };
}
