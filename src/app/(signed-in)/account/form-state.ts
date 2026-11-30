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
