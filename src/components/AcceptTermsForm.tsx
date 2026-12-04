'use client';

import { useActionState, useId } from 'react';

import type { AcceptTermsFormState } from '@/app/accept-terms/form-state';
import { INITIAL_ACCEPT_TERMS_FORM } from '@/app/accept-terms/form-state';
import { translator, type Language } from '@/messages';
import { termsDate } from '@/terms';

import { SolidPillButton } from './PillButton';
import styles from './SignUpForm.module.css';

export type AcceptTermsFormProps = {
  readonly language: Language;
  /** Where the visitor was going. */
  readonly next: string;
  readonly action: (previous: AcceptTermsFormState, form: FormData) => Promise<AcceptTermsFormState>;
};

/**
 * The question of `/accept-terms` (Story 10.2): the version's date, the links to both texts, the box and "Aceitar e
 * continuar". The date is the version the form sends, so after `request.terms_outdated` it is the new one. Without
 * JavaScript the form still posts to the Server Action.
 */
export function AcceptTermsForm({ language, next, action }: AcceptTermsFormProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL_ACCEPT_TERMS_FORM);
  const id = useId();
  const onBox = state.error !== null && state.field === 'terms';
  return (
    <form action={formAction} className={styles.form} noValidate>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="termsVersion" value={state.termsVersion} />
      {state.error !== null && !onBox ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={styles.field}>
        <p className={styles.hint}>{t('legal.version', { date: termsDate(language, state.termsVersion) })}</p>
        <p className={styles.links}>
          <a href="/terms" target="_blank" rel="noopener">
            {t('signUp.readTerms')}
          </a>
          <a href="/privacy" target="_blank" rel="noopener">
            {t('signUp.readPrivacy')}
          </a>
        </p>
        <label className={styles.check}>
          <input
            type="checkbox"
            name="terms"
            value="accepted"
            defaultChecked={state.termsAccepted}
            aria-invalid={onBox}
            aria-describedby={onBox ? `${id}-error` : undefined}
          />
          {t('signUp.terms')}
        </label>
        {onBox ? (
          <p id={`${id}-error`} role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <SolidPillButton type="submit" disabled={pending} pending={pending} className={styles.submit}>
        {t('legal.accept.submit')}
      </SolidPillButton>
    </form>
  );
}
