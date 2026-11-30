'use server';

import { redirect } from 'next/navigation';

import { errorText, problemFields } from '@/messages';
import { currentPreferences } from '@/preferences';
import { requestRecovery } from '@/server/accounts';

import type { ForgotPasswordFormState } from './form-state';

/** Longer than any address the backend accepts, so a cut never turns a refused address into an accepted one. */
const EMAIL_LIMIT = 320;

/**
 * "Enviar link" on `/forgot-password` (Story 8.3): the backend answers the same 202 whatever the address, and the
 * visitor goes on to `/forgot-password/sent`, which names no address. An address the backend refuses comes back under
 * the field, as typed; any other failure above the form. A closed recovery goes back to `/forgot-password`, which says
 * so. The mail is in the interface's language. The proxy and Next.js refuse a cross-origin POST before this runs;
 * nothing here logs the address.
 */
export async function requestRecoveryAction(_previous: ForgotPasswordFormState, form: FormData): Promise<ForgotPasswordFormState> {
  const typed = form.get('email');
  const email = typeof typed === 'string' ? typed.trim().slice(0, EMAIL_LIMIT) : '';
  const { language } = await currentPreferences();
  const result = await requestRecovery(email, language);
  if (result.ok) {
    redirect('/forgot-password/sent');
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.sign_up_closed') {
    redirect('/forgot-password');
  }
  return { email, error: errorText(result.problem, language), field: code === 'request.email_invalid' ? 'email' : null };
}
