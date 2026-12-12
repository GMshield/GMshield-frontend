'use client';

import { useActionState, useId, useState } from 'react';

import { INITIAL_RESET_PASSWORD_FORM, type ResetPasswordFormState } from '@/app/reset-password/form-state';
import { translator, type Language } from '@/messages';

import { PasswordInput } from './PasswordInput';
import { PasswordStrength } from './PasswordStrength';
import { SolidPillButton } from './PillButton';
// The same bordered fields as password sign-up (Story 8.1).
import styles from './SignUpForm.module.css';

export type ResetPasswordFormProps = {
  readonly language: Language;
  readonly token: string;
  readonly action: (previous: ResetPasswordFormState, form: FormData) => Promise<ResetPasswordFormState>;
};

/**
 * The new password on `/reset-password` (Story 8.3): "Nova senha" with the live checklist of the rules and the
 * strength meter under it (`PasswordStrength`), and "Salvar
 * senha", the one solid pill of the screen. The link's token rides in a hidden field. A password the rules refuse comes
 * back under the field; any other refusal above the form. The field has no `maxLength`, which would cut a pasted
 * password silently. Without JavaScript the form still posts to the Server Action.
 */
export function ResetPasswordForm({ language, token, action }: ResetPasswordFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_RESET_PASSWORD_FORM);
  const id = useId();
  // What the field holds, for the live checklist, tagged with the action state it was typed under: a refusal
  // resets the form (React empties the fields), so a value typed under an earlier state is no longer there. A submit
  // clears it too: an accepted change may redirect back to the same page with no new state, its field emptied.
  const [typed, setTyped] = useState({ value: '', state });
  const password = typed.state === state ? typed.value : '';
  const passwordError = state.error !== null && state.field === 'password';
  return (
    <form action={formAction} className={styles.form} noValidate onSubmit={() => setTyped({ value: '', state })}>
      {state.error !== null && state.field === null ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <div className={styles.field}>
        <label htmlFor={`${id}-password`} className={styles.label}>
          {t('recovery.password')}
        </label>
        <PasswordInput
          id={`${id}-password`}
          name="password"
          language={language}
          label={t('recovery.password')}
          className={styles.input}
          autoComplete="new-password"
          aria-invalid={passwordError}
          aria-describedby={[`${id}-password-hint`, passwordError ? `${id}-password-error` : null].filter(Boolean).join(' ')}
          onInput={(event) => setTyped({ value: event.currentTarget.value, state })}
        />
        <PasswordStrength language={language} id={`${id}-password-hint`} password={password} />
        {passwordError ? (
          <p id={`${id}-password-error`} role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('recovery.submit')}
      </SolidPillButton>
    </form>
  );
}
