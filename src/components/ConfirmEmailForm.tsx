'use client';

import { useActionState } from 'react';

import { INITIAL_CONFIRM_EMAIL_FORM, type ConfirmEmailFormState } from '@/app/confirm-email/form-state';
import { translator, type Language } from '@/messages';

import { SolidPillButton } from './PillButton';
// The same form layout as password sign-up (Story 8.1).
import styles from './SignUpForm.module.css';

export type ConfirmEmailFormProps = {
  readonly language: Language;
  readonly token: string;
  readonly action: (previous: ConfirmEmailFormState, form: FormData) => Promise<ConfirmEmailFormState>;
};

/**
 * The confirmation on `/confirm-email` (Story 8.4 part B): "Confirmar novo e-mail", the one solid pill of the screen.
 * The link's token rides in a hidden field; any other failure comes back above the button (the link may be used up by then, and a new one asked for). Without
 * JavaScript the form still posts to the Server Action.
 */
export function ConfirmEmailForm({ language, token, action }: ConfirmEmailFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_CONFIRM_EMAIL_FORM);
  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error === null ? null : (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
      <input type="hidden" name="token" value={token} />
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('confirmEmail.submit')}
      </SolidPillButton>
    </form>
  );
}
