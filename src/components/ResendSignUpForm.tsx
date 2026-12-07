'use client';

import { useActionState, useEffect, useRef } from 'react';

import { INITIAL_RESEND_FORM, type ResendFormState } from '@/app/sign-up/sent/form-state';
import { translator, type Language } from '@/messages';

import { Notice } from './Notice';
import { PillButton } from './PillButton';
import styles from './ResendSignUpForm.module.css';

export type ResendSignUpFormProps = {
  readonly language: Language;
  /** Whether this browser keeps a pending sign-up: only then is there something to send again. */
  readonly pending: boolean;
  readonly action: (previous: ResendFormState, form: FormData) => Promise<ResendFormState>;
};

/**
 * "Enviar de novo" on `/sign-up/sent` (Story 8.1 part B): an outlined pill, shown only while a pending sign-up is kept,
 * and its answers as inline notices (signed-out pages have no toasts): the link sent again, the request expired with a
 * way back to `/sign-up` (the button then goes, so the focus moves to that link), or another failure above the button.
 * Each answer's notice is new (keyed by its serial), so a second send shows again after the first notice was dismissed.
 * It stays mounted while the page renders again after the action, so its answer survives the cookie going away.
 * Without JavaScript the form still posts to the Server Action.
 */
export function ResendSignUpForm({ language, pending, action }: ResendSignUpFormProps) {
  const t = translator(language);
  const [state, formAction, sending] = useActionState(action, INITIAL_RESEND_FORM);
  const expired = state.outcome === 'expired';
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.outcome === 'expired') {
      // The button that had the focus is gone: the way on is the notice's link.
      form.current?.querySelector<HTMLAnchorElement>('a[href="/sign-up"]')?.focus();
    }
  }, [state.outcome, state.serial]);
  if (!pending && !expired) {
    return null;
  }
  return (
    <form ref={form} action={formAction} className={styles.form}>
      {state.outcome === 'sent' ? <Notice key={state.serial} status="success" language={language} message={t('signUp.resent')} /> : null}
      {expired ? (
        <Notice
          key={state.serial}
          status="warning"
          language={language}
          dismissible={false}
          message={t('signUp.pendingExpired')}
          link={{ href: '/sign-up', label: t('signUp.signUpAgain') }}
        />
      ) : null}
      {state.outcome === 'failed' ? <Notice key={state.serial} status="danger" language={language} message={state.error} /> : null}
      {expired ? null : (
        <p className={styles.actions}>
          <PillButton type="submit" disabled={sending} pending={sending}>
            {t('signUp.resend')}
          </PillButton>
        </p>
      )}
    </form>
  );
}
