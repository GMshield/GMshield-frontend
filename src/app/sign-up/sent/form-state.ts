/**
 * What "Enviar de novo" on `/sign-up/sent` shows after a try (Story 8.1 part B): nothing yet, the link sent again, the
 * pending sign-up expired (its cookie is gone, so the button is too), or another failure, said above the button.
 * `serial` counts the answers, so each one shows its notice again, even after the previous one was dismissed.
 */
export type ResendFormState =
  | { readonly outcome: 'idle' | 'sent' | 'expired'; readonly error: null; readonly serial: number }
  | { readonly outcome: 'failed'; readonly error: string; readonly serial: number };

export const INITIAL_RESEND_FORM: ResendFormState = { outcome: 'idle', error: null, serial: 0 };
