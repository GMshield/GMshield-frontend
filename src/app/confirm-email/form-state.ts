/** An email-change link's token: 32 random bytes in unpadded Base64url. Anything else is never sent to the backend. */
export const EMAIL_CHANGE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What the confirmation form on `/confirm-email` shows after a try that neither changed the address nor found the link
 * dead (the backend unavailable): the text, above the form.
 */
export type ConfirmEmailFormState = {
  readonly error: string | null;
};

export const INITIAL_CONFIRM_EMAIL_FORM: ConfirmEmailFormState = { error: null };
