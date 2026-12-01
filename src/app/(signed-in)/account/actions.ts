'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences, languageFrom, setPreferenceCookies } from '@/preferences';
import { changePassword, requestEmailChange } from '@/server/accounts';
import { requestDataExport } from '@/server/data-export';
import { flash } from '@/server/flash';
import { SESSION_COOKIE, currentSessionToken, endedPath, renewPath, sessionCookieFor } from '@/server/session-cookies';

import type { ChangeEmailFormState, ChangePasswordFormState } from './form-state';

const ACCOUNT_PATH = '/account';
/** Longer than any password the backend accepts, so a cut never turns a refused password into an accepted one. */
const PASSWORD_LIMIT = 1024;
/** Longer than any address the backend accepts, so a cut never turns a refused address into an accepted one. */
const EMAIL_LIMIT = 320;
const EMAIL_CODES: ReadonlySet<string> = new Set(['request.email_invalid', 'request.email_unchanged']);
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

/**
 * "Enviar link" on `/account` (Story 8.4 part B): the new address (trimmed), the current password (as typed) and the
 * interface's language go to the backend in a JSON body. Accepted (202, whatever the address), the form says a link
 * went to the new address and is valid for 24 hours; nothing changes on the account until the link is confirmed, so the
 * page keeps showing the current address. An address the backend refuses, or the one the account has now, comes back
 * under the address field as typed; a wrong current password under its own; an account linked to Google
 * (`request.email_managed_by_google`) or any other failure above the form. An ended session goes through
 * `/sign-in/ended`, a risen seal version through `/session/renew`, both back to `/account`. The proxy and Next.js refuse
 * a cross-origin POST before this runs; nothing here logs the address or the password.
 */
export async function changeEmailAction(_previous: ChangeEmailFormState, form: FormData): Promise<ChangeEmailFormState> {
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(ACCOUNT_PATH));
  }
  const typed = form.get('email');
  const email = typeof typed === 'string' ? typed.trim().slice(0, EMAIL_LIMIT) : '';
  const { language } = await currentPreferences();
  const result = await requestEmailChange(token, { email, currentPassword: password(form, 'currentPassword'), language });
  if (result.ok) {
    return { email: '', error: null, field: null, sent: true };
  }
  const { code } = problemFields(result.problem);
  if (code === 'session.required') {
    redirect(endedPath(ACCOUNT_PATH));
  }
  if (code === 'session.renewal_required') {
    redirect(renewPath(ACCOUNT_PATH));
  }
  let field: ChangeEmailFormState['field'] = null;
  if (code === 'request.current_password_wrong') {
    field = 'current';
  } else if (code !== null && EMAIL_CODES.has(code)) {
    field = 'email';
  }
  return { email, error: errorText(result.problem, language), field, sent: false };
}

/**
 * "Preparar exportação" and "Tentar de novo" on `/account` (Story 8.6 part B): asks the backend for an export of the
 * account's data, in the interface's language (its README's). Accepted (202: a new export preparing, or the one already
 * preparing), the page is rendered again, a toast says "Exportação em preparo." and the visitor stays on `/account`,
 * where the card refreshes itself until the export is ready. Any refusal is a toast saying why. An ended session goes
 * through `/sign-in/ended`, a risen seal version through `/session/renew`, both back to `/account`. A plain form posts
 * here, so it works without JavaScript; the proxy and Next.js refuse a cross-origin POST before this runs.
 */
export async function requestExportAction(): Promise<void> {
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(ACCOUNT_PATH));
  }
  const { language } = await currentPreferences();
  const t = translator(language);
  const result = await requestDataExport(token, language);
  if (!result.ok) {
    const { code } = problemFields(result.problem);
    if (code === 'session.required') {
      redirect(endedPath(ACCOUNT_PATH));
    }
    if (code === 'session.renewal_required') {
      redirect(renewPath(ACCOUNT_PATH));
    }
  }
  revalidatePath(ACCOUNT_PATH);
  await flash(result.ok ? 'success' : 'danger', result.ok ? t('account.export.requested') : errorText(result.problem, language));
  redirect(ACCOUNT_PATH);
}
