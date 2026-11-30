/** The fields of the sign-up form that a refusal can be about; null for a refusal of the whole form. */
export type SignUpField = 'username' | 'email' | 'password' | 'terms';

/**
 * What the sign-up form shows after a refused try: the text, the field it is about, and what was typed. The password
 * is never sent back to the page: it is typed again.
 */
export type SignUpFormState = {
  readonly username: string;
  readonly email: string;
  readonly termsAccepted: boolean;
  readonly error: string | null;
  readonly field: SignUpField | null;
};

export const INITIAL_SIGN_UP_FORM: SignUpFormState = { username: '', email: '', termsAccepted: false, error: null, field: null };
