'use server';

import { redirect } from 'next/navigation';

import { errorText, problemFields } from '@/messages';
import { currentPreferences } from '@/preferences';
import { signUp } from '@/server/accounts';

import type { SignUpField, SignUpFormState } from './form-state';

/** Where each refusal of the backend is shown: under its field; any other code above the form. */
const FIELD_OF: Readonly<Record<string, SignUpField>> = {
  'request.username_taken': 'username',
  'request.username_invalid': 'username',
  'request.email_invalid': 'email',
  'request.password_too_short': 'password',
  'request.password_too_long': 'password',
  'request.password_breached': 'password',
  'request.terms_required': 'terms',
};

/** Longer than any value the backend accepts, so a cut never turns a refused value into an accepted one. */
const USERNAME_LIMIT = 64;
const EMAIL_LIMIT = 320;
const PASSWORD_LIMIT = 1024;

function text(form: FormData, name: string, limit: number, trim: boolean): string {
  const value = form.get(name);
  if (typeof value !== 'string') {
    return '';
  }
  return (trim ? value.trim() : value).slice(0, limit);
}

/**
 * Password sign-up (Story 8.1): the backend answers the same 202 whatever the address, and the visitor goes on to
 * `/sign-up/sent`. A refusal comes back to the form under its field, with the username, the address and the terms kept
 * and the password left out. A closed sign-up goes back to `/sign-up`, which says so. The proxy and Next.js refuse a
 * cross-origin POST before this runs; nothing here logs what was typed.
 */
export async function signUpAction(_previous: SignUpFormState, form: FormData): Promise<SignUpFormState> {
  const username = text(form, 'username', USERNAME_LIMIT, true);
  const email = text(form, 'email', EMAIL_LIMIT, true);
  // The password is sent as typed: spaces at its ends are part of it.
  const password = text(form, 'password', PASSWORD_LIMIT, false);
  const termsAccepted = form.get('terms') === 'accepted';
  // The mail and the new account's first system and campaign are in the interface's language.
  const { language } = await currentPreferences();
  const result = await signUp({ username, email, password, termsAccepted, language });
  if (result.ok) {
    redirect('/sign-up/sent');
  }
  const { code } = problemFields(result.problem);
  if (code === 'request.sign_up_closed') {
    redirect('/sign-up');
  }
  const field = code !== null && Object.hasOwn(FIELD_OF, code) ? FIELD_OF[code]! : null;
  return { username, email, termsAccepted, error: errorText(result.problem, language), field };
}
