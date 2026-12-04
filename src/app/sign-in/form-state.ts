import { TERMS_VERSION } from '@/terms';

/** What the username form shows after a refused try: the text, the field it is about, and what was typed. */
export type UsernameFormState = {
  readonly username: string;
  readonly termsAccepted: boolean;
  /** The version of the terms the next try accepts (Story 10.2). */
  readonly termsVersion: string;
  readonly error: string | null;
  readonly field: 'username' | 'terms' | null;
};

export const INITIAL_USERNAME_FORM: UsernameFormState = {
  username: '',
  termsAccepted: false,
  termsVersion: TERMS_VERSION,
  error: null,
  field: null,
};

/**
 * What the password sign-in form shows after a refused try (Story 8.2): the text above the form and the login as typed.
 * The password is never sent back to the page: it is typed again.
 */
export type PasswordSignInFormState = {
  readonly login: string;
  readonly error: string | null;
};

export const INITIAL_PASSWORD_SIGN_IN_FORM: PasswordSignInFormState = { login: '', error: null };
