'use client';

import { useActionState, useId } from 'react';

import { INITIAL_CHANGE_EMAIL_FORM, type ChangeEmailFormState } from '@/app/(signed-in)/account/form-state';
import { translator, type Language } from '@/messages';

import { PasswordInput } from './PasswordInput';
import { PillButton } from './PillButton';
// The same bordered fields as password sign-up (Story 8.1).
import styles from './SignUpForm.module.css';

export type ChangeEmailFormProps = {
  readonly language: Language;
  readonly action: (previous: ChangeEmailFormState, form: FormData) => Promise<ChangeEmailFormState>;
};

/**
 * The email change on `/account` (Story 8.4 part B): "Novo e-mail", "Senha atual" and "Enviar link", an outlined pill
 * ("Salvar senha" stays the page's one solid pill). Sent, it says "Enviamos um link para o novo endereço. Ele vale por
 * 24 horas." above the emptied form, which can send again (a newer link replaces the older). An address the backend
 * refuses, or the current one, comes back under its field as typed; a wrong current password under its own; anything
 * else above the form. The fields have no `maxLength`, which would cut a pasted value silently. Without JavaScript the
 * form still posts to the Server Action.
 */
export function ChangeEmailForm({ language, action }: ChangeEmailFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_CHANGE_EMAIL_FORM);
  const id = useId();
  const emailError = state.error !== null && state.field === 'email';
  const currentError = state.error !== null && state.field === 'current';
  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.sent ? (
        <div role="status">
          <p className={styles.sent}>{t('account.emailLinkSent')}</p>
          <p className={styles.hint}>{t('account.emailLinkSentDetail')}</p>
        </div>
      ) : null}
      {state.error !== null && state.field === null ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-email`} className={styles.label}>
          {t('account.newEmail')}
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
      <div className={styles.field}>
        <label htmlFor={`${id}-current`} className={styles.label}>
          {t('account.currentPassword')}
        </label>
        <PasswordInput
          id={`${id}-current`}
          name="currentPassword"
          language={language}
          label={t('account.currentPassword')}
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
      <PillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('account.sendEmailLink')}
      </PillButton>
    </form>
  );
}
