'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences, languageFrom, setPreferenceCookies } from '@/preferences';
import { changePassword, deleteAccount, endSession, requestEmailChange } from '@/server/accounts';
import { requestDataExport } from '@/server/data-export';
import { flash } from '@/server/flash';
import {
  EXPIRED_COOKIE_OPTIONS,
  RETURN_COOKIE,
  RETURN_COOKIE_OPTIONS,
  SESSION_COOKIE,
  currentSessionToken,
  endedPath,
  renewPath,
  safeReturnPath,
  sessionCookieFor,
} from '@/server/session-cookies';

import { homeWithNotice } from '@/app/sign-in/notice';

import type { AccountDeleteState, ChangeEmailFormState, ChangePasswordFormState } from './form-state';

const ACCOUNT_PATH = '/account';
/** Where the fresh sign-in of "Excluir conta" comes back to (Story 8.7): the page with its confirmation open. */
const DELETE_CONFIRM_PATH = '/account?delete=confirm';
/**
 * How long the way back to the confirmation is kept (Story 8.7): the backend's freshness window (10 minutes), so an
 * abandoned re-sign-in never sends a later sign-in in this browser into the deletion dialog.
 */
const DELETE_RETURN_MAX_AGE = 10 * 60;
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

/**
 * "Excluir conta" on `/account` and "Entrar de novo" in its confirmation (Story 8.7): deleting the account needs a fresh
 * sign-in, so this ends the backend session (whatever it answers), expires the session cookie, keeps
 * `/account?delete=confirm` in the return cookie for the backend's freshness window (10 minutes) and opens the sign-in screen with "Entre de novo para excluir sua
 * conta.". A password or Google sign-in then lands back on `/account` with the confirmation open. A plain form posts
 * here, so it works without JavaScript; the proxy and Next.js refuse a cross-origin POST before this runs.
 */
export async function startAccountDeletionAction(): Promise<void> {
  const token = await currentSessionToken();
  if (token !== null) {
    // Whatever the backend answers, this browser forgets the session.
    await endSession(token);
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
  jar.set(RETURN_COOKIE, safeReturnPath(DELETE_CONFIRM_PATH), { ...RETURN_COOKIE_OPTIONS, maxAge: DELETE_RETURN_MAX_AGE });
  redirect(homeWithNotice('session.reauthentication_required'));
}

/**
 * "Excluir conta" in the confirmation of `/account?delete=confirm` (Story 8.7): the backend deletes the account (204),
 * after which every session of it has ended; this browser's session and return cookies expire and the sign-in screen
 * says "Conta excluída." (a signed-out screen has no toasts). A sign-in older than the backend's window
 * (`session.reauthentication_required`) comes back as the dialog's alert with "Entrar de novo", nothing deleted; an ended
 * session goes through `/sign-in/ended`, a risen seal version through `/session/renew`, both back to the confirmation;
 * any other failure comes back as its text. The proxy and Next.js refuse a cross-origin POST before this runs.
 */
export async function deleteAccountAction(): Promise<AccountDeleteState> {
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(DELETE_CONFIRM_PATH));
  }
  const { language } = await currentPreferences();
  const result = await deleteAccount(token);
  if (result.ok) {
    const jar = await cookies();
    jar.set(SESSION_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    jar.set(RETURN_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    redirect(homeWithNotice('account.deleted'));
  }
  const { code } = problemFields(result.problem);
  if (code === 'session.required') {
    redirect(endedPath(DELETE_CONFIRM_PATH));
  }
  if (code === 'session.renewal_required') {
    redirect(renewPath(DELETE_CONFIRM_PATH));
  }
  if (code === 'session.reauthentication_required') {
    return { error: translator(language)('account.delete.stale'), reauthenticate: true };
  }
  return { error: errorText(result.problem, language), reauthenticate: false };
}
