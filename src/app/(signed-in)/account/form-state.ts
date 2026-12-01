/**
 * What the password form on `/account` shows after a refused try (Story 8.4): the text, and the field it is about
 * (`current` for a wrong current password, `new` for a new one the rules refuse, else above the form). The passwords are
 * never sent back to the page: they are typed again.
 */
export type ChangePasswordFormState = {
  readonly error: string | null;
  readonly field: 'current' | 'new' | null;
};

export const INITIAL_CHANGE_PASSWORD_FORM: ChangePasswordFormState = { error: null, field: null };

/**
 * What the email form on `/account` shows (Story 8.4 part B): after a refused try, the text, the field it is about
 * (`email` for an address the backend refuses or the one the account has now, `current` for a wrong current password,
 * else above the form) and the address as typed; after an accepted one, `sent`, which says a link went to the new
 * address. The password is never sent back to the page.
 */
export type ChangeEmailFormState = {
  readonly email: string;
  readonly error: string | null;
  readonly field: 'email' | 'current' | null;
  readonly sent: boolean;
};

export const INITIAL_CHANGE_EMAIL_FORM: ChangeEmailFormState = { email: '', error: null, field: null, sent: false };

/**
 * What the confirmation of "Excluir conta" shows after a refused delete (Story 8.7): the text, and whether the refusal
 * asks for a fresh sign-in (then "Entrar de novo" sits beside it). An accepted delete never comes back: it leaves.
 */
export type AccountDeleteState = {
  readonly error: string | null;
  readonly reauthenticate: boolean;
};

export const INITIAL_ACCOUNT_DELETE: AccountDeleteState = { error: null, reauthenticate: false };
