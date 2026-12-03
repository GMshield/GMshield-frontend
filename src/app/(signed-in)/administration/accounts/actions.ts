'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import type { AllowlistActionState } from '@/components/AllowlistAction';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { currentAccount, renewSession } from '@/server/accounts';
import { changeAllowlist } from '@/server/administration';
import { flash } from '@/server/flash';
import { SESSION_COOKIE, currentSessionToken, endedPath, safeReturnPath, sessionCookieFor } from '@/server/session-cookies';

const PATH = '/administration/accounts';
const HOME = '/';
/** An id as the backend mints it; anything else is an item nowhere. */
const ID = /^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;

/** The list the form was on, with its filters and page; the plain list for any other address. */
function listPath(form: FormData): string {
  const path = safeReturnPath(form.get('path'));
  return path.startsWith(`${PATH}?`) ? path : PATH;
}

/**
 * Renews the session here, then goes to `path`. A redirect to `/session/renew` would not do: Next.js follows an action's
 * redirect on the server, so the renewal would run there and its cookie never reach the browser. A renewal another
 * request won goes on too: that request's answer carries the new cookie. An ended session goes through `/sign-in/ended`.
 */
async function renewAndGo(token: string, path: string): Promise<never> {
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

/** What a refusal leads to: the sign-in, a renewal (with a notice that nothing changed), or its text in the row, never a code. */
async function refused(problem: unknown, token: string, path: string): Promise<AllowlistActionState> {
  const { code } = problemFields(problem);
  const { language } = await currentPreferences();
  if (code === 'session.required') {
    redirect(endedPath(path));
  }
  if (code === 'session.renewal_required') {
    await flash('warning', translator(language)('feedback.allowlistNotChanged'));
    await renewAndGo(token, path);
  }
  return { error: errorText(problem, language) };
}

/**
 * "Adicionar à lista de permissão" and "Remover da lista de permissão", confirmed on an account's row (Story 9.6): the
 * account's id, the change and the list's address. Once the backend has done it, a toast says so and the list is read
 * again where it is, filters and page kept. Who removed themselves goes to the home page with the toast, their session
 * renewed, so the "Administração" entry is gone. A refusal comes back as text. A malformed form never reaches the backend.
 */
export async function changeAllowlistAction(_previous: AllowlistActionState, form: FormData): Promise<AllowlistActionState> {
  const { language } = await currentPreferences();
  const t = translator(language);
  const path = listPath(form);
  const id = form.get('id');
  const change = form.get('change');
  if (typeof id !== 'string' || !ID.test(id) || (change !== 'add' && change !== 'remove')) {
    return { error: errorText({ category: 'request', code: 'request.invalid' }, language) };
  }
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(path));
  }
  // Read before the change: afterwards the session of who removed themselves must renew first.
  const me = await currentAccount(token);
  if (!me.ok) {
    return refused(me.problem, token, path);
  }
  const result = await changeAllowlist(token, id, change);
  if (!result.ok) {
    return refused(result.problem, token, path);
  }
  if (change === 'remove' && me.data.id === id.toLowerCase()) {
    await flash('success', t('feedback.allowlistLeft'));
    await renewAndGo(token, HOME);
  }
  await flash('success', t(change === 'add' ? 'feedback.allowlistAdded' : 'feedback.allowlistRemoved'));
  revalidatePath('/', 'layout');
  return { error: null };
}
