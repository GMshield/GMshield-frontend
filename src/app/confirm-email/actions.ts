'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { SIGN_IN_PATH } from '@/app/sign-in/notice';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { confirmEmailChange } from '@/server/accounts';
import { flash } from '@/server/flash';
import { currentSessionToken } from '@/server/session-cookies';

import { EMAIL_CHANGE_TOKEN, type ConfirmEmailFormState } from './form-state';

/** Where a browser signed in goes once the address changed: its account page, which renews the session first. */
const ACCOUNT_PATH = '/account';
/** Where a browser signed out goes: the sign-in screen, which says the address changed. */
const SIGNED_OUT_DONE = `${SIGN_IN_PATH}?notice=email_changed`;
/** `/confirm-email` without a token: the page that says the link is no longer valid. */
const INVALID_LINK = '/confirm-email';

/**
 * "Confirmar novo e-mail" on `/confirm-email` (Story 8.4 part B): the link's token goes to the backend in a JSON body,
 * with the interface's language for the notice to the old address. No session is needed: the link may be opened in
 * another browser. Accepted, the account has its new address and its sessions renew under the new seal version: a
 * browser signed in here gets the toast "E-mail alterado" and goes to `/account` (the shell's layout rendered again);
 * a browser signed out goes to `/sign-in`, which says the address changed. A malformed, unknown, expired, used or replaced
 * link, or an address another account took meanwhile, goes to `/confirm-email` without the token, which says "Este link
 * não vale mais"; any other failure (the backend unavailable) comes back above the form: the backend may already have used the
 * link up, so the user may need to ask for a new one on `/account`. The proxy
 * and Next.js refuse a cross-origin POST before this runs; nothing here logs the token.
 */
export async function confirmEmailAction(_previous: ConfirmEmailFormState, form: FormData): Promise<ConfirmEmailFormState> {
  const token = form.get('token');
  if (typeof token !== 'string' || !EMAIL_CHANGE_TOKEN.test(token)) {
    redirect(INVALID_LINK);
  }
  const { language } = await currentPreferences();
  const result = await confirmEmailChange(token, language);
  if (result.ok) {
    if ((await currentSessionToken()) !== null) {
      await flash('success', translator(language)('account.emailChanged'));
      revalidatePath('/', 'layout');
      redirect(ACCOUNT_PATH);
    }
    redirect(SIGNED_OUT_DONE);
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.email_change_invalid') {
    redirect(INVALID_LINK);
  }
  return { error: errorText(result.problem, language) };
}
