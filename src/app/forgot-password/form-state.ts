/**
 * What the recovery request form shows after a refused try: the text, whether it is about the address (else it is
 * shown above the form), and the address as typed.
 */
export type ForgotPasswordFormState = {
  readonly email: string;
  readonly error: string | null;
  readonly field: 'email' | null;
};

export const INITIAL_FORGOT_PASSWORD_FORM: ForgotPasswordFormState = { email: '', error: null, field: null };
