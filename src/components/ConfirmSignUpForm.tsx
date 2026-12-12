'use client';

import { useActionState, useId } from 'react';

import { INITIAL_CONFIRM_FORM, type ConfirmFormState } from '@/app/confirm/form-state';
import { translator, type Language } from '@/messages';

import { PasswordInput } from './PasswordInput';
import { SolidPillButton } from './PillButton';
import styles from './SignUpForm.module.css';

export type ConfirmSignUpFormProps = {
  readonly language: Language;
  readonly token: string;
  readonly action: (previous: ConfirmFormState, form: FormData) => Promise<ConfirmFormState>;
};

/**
 * The confirmation of a password sign-up (Story 8.1): the password chosen at sign-up and "Confirmar", the one solid
 * pill of the screen. The link's token rides in a hidden field. A wrong password comes back under the field; any other
 * refusal above the form. Without JavaScript the form still posts to the Server Action.
 */
export function ConfirmSignUpForm({ language, token, action }: ConfirmSignUpFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_CONFIRM_FORM);
  const id = useId();
  const passwordError = state.error !== null && state.field === 'password';
  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error !== null && state.field === null ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <div className={styles.field}>
        <label htmlFor={`${id}-password`} className={styles.label}>
          {t('confirm.password')}
        </label>
        <PasswordInput
          id={`${id}-password`}
          name="password"
          language={language}
          label={t('confirm.password')}
          className={styles.input}
          autoComplete="current-password"
          aria-invalid={passwordError}
          aria-describedby={passwordError ? `${id}-password-error` : undefined}
        />
        {passwordError ? (
          <p id={`${id}-password-error`} role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('confirm.submit')}
      </SolidPillButton>
    </form>
  );
}
