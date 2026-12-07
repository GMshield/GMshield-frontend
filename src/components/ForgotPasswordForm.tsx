'use client';

import { useActionState, useId } from 'react';

import { INITIAL_FORGOT_PASSWORD_FORM, type ForgotPasswordFormState } from '@/app/forgot-password/form-state';
import { translator, type Language } from '@/messages';

import { SolidPillButton } from './PillButton';
// The same bordered fields as password sign-up (Story 8.1).
import styles from './SignUpForm.module.css';

export type ForgotPasswordFormProps = {
  readonly language: Language;
  readonly action: (previous: ForgotPasswordFormState, form: FormData) => Promise<ForgotPasswordFormState>;
};

/**
 * The recovery request on `/forgot-password` (Story 8.3): the account's address and "Enviar link", the one solid pill
 * of the screen. An address the backend refuses comes back under the field, as typed; any other refusal above the form.
 * The field has no `maxLength`, which would cut a pasted address silently: the backend refuses one that is too long.
 * Without JavaScript the form still posts to the Server Action.
 */
export function ForgotPasswordForm({ language, action }: ForgotPasswordFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_FORGOT_PASSWORD_FORM);
  const id = useId();
  const emailError = state.error !== null && state.field === 'email';
  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error !== null && state.field === null ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-email`} className={styles.label}>
          {t('recovery.email')}
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          className={styles.input}
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state.email}
          aria-invalid={emailError}
          aria-describedby={emailError ? `${id}-email-error` : undefined}
        />
        {emailError ? (
          <p id={`${id}-email-error`} role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('recovery.send')}
      </SolidPillButton>
    </form>
  );
}
