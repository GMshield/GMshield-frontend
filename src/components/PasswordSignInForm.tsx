'use client';

import { useActionState, useId } from 'react';

import { INITIAL_PASSWORD_SIGN_IN_FORM, type PasswordSignInFormState } from '@/app/sign-in/form-state';
import { translator, type Language } from '@/messages';

import { PasswordInput } from './PasswordInput';
import { SolidPillButton } from './PillButton';
// The same bordered fields as password sign-up (Story 8.1).
import styles from './SignUpForm.module.css';

export type PasswordSignInFormProps = {
  readonly language: Language;
  readonly action: (previous: PasswordSignInFormState, form: FormData) => Promise<PasswordSignInFormState>;
};

/**
 * Password sign-in on `/sign-in` (Story 8.2): the username or address, the password, and "Entrar", the one solid pill of the
 * screen. A refusal comes back above the form (one message for every wrong case), with the login kept and the password
 * typed again. Neither field has a `maxLength`, which would cut a pasted value silently. Without JavaScript the form
 * still posts to the Server Action.
 */
export function PasswordSignInForm({ language, action }: PasswordSignInFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_PASSWORD_SIGN_IN_FORM);
  const id = useId();
  const failed = state.error !== null;
  return (
    <form action={formAction} className={styles.form} aria-label={t('signIn.title')} noValidate>
      {failed ? (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-login`} className={styles.label}>
          {t('signIn.login')}
        </label>
        <input
          id={`${id}-login`}
          name="login"
          className={styles.input}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state.login}
          aria-invalid={failed}
          aria-describedby={failed ? `${id}-error` : undefined}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-password`} className={styles.label}>
          {t('signIn.password')}
        </label>
        <PasswordInput
          id={`${id}-password`}
          name="password"
          language={language}
          label={t('signIn.password')}
          className={styles.input}
          autoComplete="current-password"
          aria-invalid={failed}
          aria-describedby={failed ? `${id}-error` : undefined}
        />
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('signIn.submit')}
      </SolidPillButton>
    </form>
  );
}
