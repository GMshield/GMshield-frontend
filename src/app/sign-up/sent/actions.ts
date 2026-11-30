'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { errorText, problemFields } from '@/messages';
import { currentPreferences } from '@/preferences';
import { resendSignUp } from '@/server/accounts';
import { EXPIRED_COOKIE_OPTIONS, PENDING_COOKIE, currentPendingSignUp } from '@/server/session-cookies';

import type { ResendFormState } from './form-state';

/**
 * "Enviar de novo" on `/sign-up/sent` (Story 8.1 part B): the pending sign-up kept in its cookie goes back to the
 * backend, which mails the same account again, in the interface's language. Nothing names an address. A pending the
 * backend no longer knows (or a cookie already gone) clears the cookie and says the request expired; a closed sign-up
 * goes to `/sign-up`, which says so; any other failure is said above the button and the cookie stays for another try.
 * The proxy and Next.js refuse a cross-origin POST before this runs; nothing here logs the pending.
 */
export async function resendSignUpAction(previous: ResendFormState): Promise<ResendFormState> {
  const serial = previous.serial + 1;
  const pending = await currentPendingSignUp();
  if (pending === null) {
    (await cookies()).set(PENDING_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    return { outcome: 'expired', error: null, serial };
  }
  const { language } = await currentPreferences();
  const result = await resendSignUp(pending, language);
  if (result.ok) {
    return { outcome: 'sent', error: null, serial };
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.sign_up_closed') {
    redirect('/sign-up');
  }
  if (code === 'request.pending_invalid') {
    (await cookies()).set(PENDING_COOKIE, '', EXPIRED_COOKIE_OPTIONS);
    return { outcome: 'expired', error: null, serial };
  }
  return { outcome: 'failed', error: errorText(result.problem, language), serial };
}
