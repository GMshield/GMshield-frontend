'use client';

import { useActionState, useId } from 'react';

import { INITIAL_CHANGE_PASSWORD_FORM, type ChangePasswordFormState } from '@/app/(signed-in)/account/form-state';
import { translator, type Language } from '@/messages';

import { SolidPillButton } from './PillButton';
// The same bordered fields as password sign-up (Story 8.1).
import styles from './SignUpForm.module.css';

export type ChangePasswordFormProps = {
  readonly language: Language;
  /** The account's username, for password managers only: it rides in a hidden field and is never posted on. */
  readonly username: string;
  readonly action: (previous: ChangePasswordFormState, form: FormData) => Promise<ChangePasswordFormState>;
};

/**
 * The password change on `/account` (Story 8.4): "Senha atual", "Nova senha" with the rules of sign-up under it, and
 * "Salvar senha", the one solid pill of the page. A wrong current password comes back under its field, a new one the
 * rules refuse under its own, anything else above the form. The fields have no `maxLength`, which would cut a pasted
 * password silently. Without JavaScript the form still posts to the Server Action.
 */
export function ChangePasswordForm({ language, username, action }: ChangePasswordFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_CHANGE_PASSWORD_FORM);
  const id = useId();
  const currentError = state.error !== null && state.field === 'current';
  const newError = state.error !== null && state.field === 'new';
  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error !== null && state.field === null ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      {/* Lets a password manager tie the new password to this account. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <div className={styles.field}>
        <label htmlFor={`${id}-current`} className={styles.label}>
          {t('account.currentPassword')}
        </label>
        <input
          id={`${id}-current`}
          name="currentPassword"
          type="password"
          className={styles.input}
          autoComplete="current-password"
          aria-invalid={currentError}
          aria-describedby={currentError ? `${id}-current-error` : undefined}
        />
        {currentError ? (
          <p id={`${id}-current-error`} role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-new`} className={styles.label}>
          {t('account.newPassword')}
        </label>
        <input
          id={`${id}-new`}
          name="newPassword"
          type="password"
          className={styles.input}
          autoComplete="new-password"
          aria-invalid={newError}
          aria-describedby={[`${id}-new-hint`, newError ? `${id}-new-error` : null].filter(Boolean).join(' ')}
        />
        <p id={`${id}-new-hint`} className={styles.hint}>
          {t('signUp.passwordHint')}
        </p>
        {newError ? (
          <p id={`${id}-new-error`} role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('account.savePassword')}
      </SolidPillButton>
    </form>
  );
}
