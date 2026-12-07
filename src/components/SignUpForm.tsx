'use client';

import { useActionState, useId } from 'react';

import type { SignUpField, SignUpFormState } from '@/app/sign-up/form-state';
import { INITIAL_SIGN_UP_FORM } from '@/app/sign-up/form-state';
import { translator, type Language } from '@/messages';

import { SolidPillButton } from './PillButton';
import styles from './SignUpForm.module.css';

export type SignUpFormProps = {
  readonly language: Language;
  readonly action: (previous: SignUpFormState, form: FormData) => Promise<SignUpFormState>;
};

/**
 * Password sign-up (Story 8.1): the username, the email address, the password, the acceptance of the terms and the
 * privacy notice (both linked), and "Criar conta", the one solid pill of the screen. A refusal comes back as a message
 * under the field it is about (any other above the form), with the username, the address and the terms kept; the
 * password is typed again. The username and the password have no `maxLength`, which would cut a pasted value
 * silently: the backend refuses one that is too long with its code. Without JavaScript the form still posts to the
 * Server Action.
 */
export function SignUpForm({ language, action }: SignUpFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_SIGN_UP_FORM);
  const id = useId();
  const errorOn = (field: SignUpField) => state.error !== null && state.field === field;
  const describedBy = (field: SignUpField, hint: boolean) =>
    [hint ? `${id}-${field}-hint` : null, errorOn(field) ? `${id}-${field}-error` : null].filter(Boolean).join(' ') || undefined;
  const fieldError = (field: SignUpField) =>
    errorOn(field) ? (
      <p id={`${id}-${field}-error`} role="alert" className={styles.error}>
        {state.error}
      </p>
    ) : null;
  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error !== null && state.field === null ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-username`} className={styles.label}>
          {t('signUp.username')}
        </label>
        <input
          id={`${id}-username`}
          name="username"
          className={styles.input}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state.username}
          aria-invalid={errorOn('username')}
          aria-describedby={describedBy('username', true)}
        />
        <p id={`${id}-username-hint`} className={styles.hint}>
          {t('signUp.usernameHint')}
        </p>
        {fieldError('username')}
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-email`} className={styles.label}>
          {t('signUp.email')}
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          className={styles.input}
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          defaultValue={state.email}
          aria-invalid={errorOn('email')}
          aria-describedby={describedBy('email', false)}
        />
        {fieldError('email')}
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-password`} className={styles.label}>
          {t('signUp.password')}
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          className={styles.input}
          autoComplete="new-password"
          aria-invalid={errorOn('password')}
          aria-describedby={describedBy('password', true)}
        />
        <p id={`${id}-password-hint`} className={styles.hint}>
          {t('signUp.passwordHint')}
        </p>
        {fieldError('password')}
      </div>
      <div className={styles.field}>
        <input type="hidden" name="termsVersion" value={state.termsVersion} />
        <label className={styles.check}>
          <input
            type="checkbox"
            name="terms"
            value="accepted"
            defaultChecked={state.termsAccepted}
            aria-invalid={errorOn('terms')}
            aria-describedby={describedBy('terms', false)}
          />
          {t('signUp.terms')}
        </label>
        <p className={styles.links}>
          <a href="/terms" target="_blank" rel="noopener">
            {t('signUp.readTerms')}
          </a>
          <a href="/privacy" target="_blank" rel="noopener">
            {t('signUp.readPrivacy')}
          </a>
        </p>
        {fieldError('terms')}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('signUp.submit')}
      </SolidPillButton>
    </form>
  );
}
