'use client';

import { useActionState, useId, useState } from 'react';

import type { SignUpField, SignUpFormState } from '@/app/sign-up/form-state';
import { INITIAL_SIGN_UP_FORM } from '@/app/sign-up/form-state';
import { translator, type Language } from '@/messages';

import { PasswordInput } from './PasswordInput';
import { PasswordStrength } from './PasswordStrength';
import { SolidPillButton } from './PillButton';
import styles from './SignUpForm.module.css';
import { TermsConsent, type LegalTexts } from './TermsConsent';

export type SignUpFormProps = {
  readonly language: Language;
  readonly action: (previous: SignUpFormState, form: FormData) => Promise<SignUpFormState>;
  /** The terms of use and the privacy notice, for the dialog the acceptance opens. */
  readonly legal: LegalTexts;
};

/**
 * Password sign-up (Story 8.1): the username, the email address, the password, the acceptance of the terms and the
 * privacy notice (both open in a dialog over the form, `TermsConsent`), and "Criar conta", the one solid pill of the screen. A refusal comes back as a message
 * under the field it is about (any other above the form), with the username, the address and the terms kept; the
 * password is typed again. Under the password, a live checklist of its rules and a strength meter (`PasswordStrength`)
 * guide without blocking: the backend decides. The username and the password have no `maxLength`, which would cut a pasted value
 * silently: the backend refuses one that is too long with its code. Without JavaScript the form still posts to the
 * Server Action.
 */
export function SignUpForm({ language, action, legal }: SignUpFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_SIGN_UP_FORM);
  const id = useId();
  // What the password field holds, for the live checklist, tagged with the action state it was typed under: a refusal
  // resets the form (React empties the fields), so a value typed under an earlier state is no longer there. A submit
  // clears it too: an accepted change may redirect back to the same page with no new state, its field emptied.
  const [typed, setTyped] = useState({ value: '', state });
  const password = typed.state === state ? typed.value : '';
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
    <form action={formAction} className={styles.form} noValidate onSubmit={() => setTyped({ value: '', state })}>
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
        <PasswordInput
          id={`${id}-password`}
          name="password"
          language={language}
          label={t('signUp.password')}
          className={styles.input}
          autoComplete="new-password"
          aria-invalid={errorOn('password')}
          aria-describedby={describedBy('password', true)}
          onInput={(event) => setTyped({ value: event.currentTarget.value, state })}
        />
        <PasswordStrength language={language} id={`${id}-password-hint`} password={password} />
        {fieldError('password')}
      </div>
      <div className={styles.field}>
        <input type="hidden" name="termsVersion" value={state.termsVersion} />
        <TermsConsent
          language={language}
          legal={legal}
          version={state.termsVersion}
          defaultChecked={state.termsAccepted}
          invalid={errorOn('terms')}
          describedBy={describedBy('terms', false)}
        />
        {fieldError('terms')}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('signUp.submit')}
      </SolidPillButton>
    </form>
  );
}
