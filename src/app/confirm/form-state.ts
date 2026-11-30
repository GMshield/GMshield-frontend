/** A confirmation link's token: 32 random bytes in unpadded Base64url. Anything else is never sent to the backend. */
export const CONFIRMATION_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What the confirmation form shows after a refused try: the text, and whether it is about the password (else it is
 * shown above the form). The password is never sent back to the page: it is typed again.
 */
export type ConfirmFormState = {
  readonly error: string | null;
  readonly field: 'password' | null;
};

export const INITIAL_CONFIRM_FORM: ConfirmFormState = { error: null, field: null };
