'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { errorText, problemFields } from '@/messages';
import { currentPreferences } from '@/preferences';
import { acceptTerms } from '@/server/accounts';
import { acceptTermsPath, currentSessionToken, endedPath, renewPath, safeReturnPath, signedInPath, signedOutPath } from '@/server/session-cookies';
import { termsAfter, termsVersionOf } from '@/terms';

import type { AcceptTermsFormState } from './form-state';

/**
 * "Aceitar e continuar" on `/accept-terms` (Story 10.2): the backend records the version the form showed, and the visitor
 * goes on to where they were going. An unticked box, or terms that changed since, come back under the box. No session,
 * an ended one and one to renew come back to the question. The proxy and Next.js refuse a cross-origin POST before this
 * runs.
 */
export async function acceptTermsAction(_previous: AcceptTermsFormState, form: FormData): Promise<AcceptTermsFormState> {
  const next = safeReturnPath(form.get('next'));
  const here = acceptTermsPath(next);
  const token = await currentSessionToken();
  if (token === null) {
    redirect(signedOutPath(here));
  }
  const termsAccepted = form.get('terms') === 'accepted';
  const termsVersion = termsVersionOf(form);
  const { language } = await currentPreferences();
  const result = await acceptTerms(token, { termsAccepted, termsVersion });
  if (result.ok) {
    // A layout from before the answer (the Account page's) is not shown again.
    revalidatePath('/', 'layout');
    redirect(signedInPath(next));
  }
  const { code } = problemFields(result.problem);
  if (code === 'session.required') {
    redirect(endedPath(here));
  }
  if (code === 'session.renewal_required') {
    redirect(renewPath(here));
  }
  return {
    ...termsAfter(code, termsAccepted, termsVersion),
    error: errorText(result.problem, language),
    field: code === 'request.terms_required' || code === 'request.terms_outdated' ? 'terms' : null,
  };
}
