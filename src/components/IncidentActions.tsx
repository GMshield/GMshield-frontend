'use client';

import { startTransition, useActionState, useState } from 'react';

import { NO_INCIDENT_CHANGE, type IncidentChange, type IncidentChangeState } from '@/app/(signed-in)/administration/incident/form-state';
import { translator, type Language } from '@/messages';

import { ConfirmationDialog } from './ConfirmationDialog';
import styles from './IncidentActions.module.css';
import { PillButton } from './PillButton';

export type IncidentActionsProps = {
  readonly noticeId: string;
  /** Whether it was never mailed: "Enviar por e-mail" is offered. */
  readonly mailable: boolean;
  /** Whether its mails are still going out: withdrawing it says that the rest stop. */
  readonly sending: boolean;
  readonly language: Language;
  readonly action: (previous: IncidentChangeState, form: FormData) => Promise<IncidentChangeState>;
};

/**
 * "Enviar por e-mail" and "Retirar" on the notice shown (Story 10.3). Each opens a confirmation that says what follows,
 * then posts to the Server Action; a refusal shows under them as an alert. The pills stay focusable (`aria-disabled`)
 * while the change runs, so the dialog gives focus back to them.
 */
export function IncidentActions({ noticeId, mailable, sending, language, action }: IncidentActionsProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, NO_INCIDENT_CHANGE);
  const [asked, setAsked] = useState<IncidentChange | null>(null);
  // What the dialog was last opened for: it keeps its words while it closes.
  const [shown, setShown] = useState<IncidentChange>('withdraw');
  const ask = (change: IncidentChange) => {
    if (!pending) {
      setShown(change);
      setAsked(change);
    }
  };
  const post = (change: IncidentChange) => {
    setAsked(null);
    const data = new FormData();
    data.set('id', noticeId);
    data.set('change', change);
    startTransition(() => formAction(data));
  };
  return (
    <div className={styles.actions}>
      <div className={styles.buttons}>
        {mailable ? (
          <PillButton aria-haspopup="dialog" aria-disabled={pending} pending={pending && shown === 'mail'} onClick={() => ask('mail')}>
            {t('administration.incident.sendMail')}
          </PillButton>
        ) : null}
        <PillButton variant="danger" aria-haspopup="dialog" aria-disabled={pending} pending={pending && shown === 'withdraw'} onClick={() => ask('withdraw')}>
          {t('administration.incident.withdraw')}
        </PillButton>
      </div>
      {state.error === null || pending ? null : (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
      <ConfirmationDialog
        open={asked !== null}
        title={t(shown === 'mail' ? 'administration.incident.mailTitle' : 'administration.incident.withdrawTitle')}
        consequence={t(
          shown === 'mail'
            ? 'administration.incident.mailConsequence'
            : sending
              ? 'administration.incident.withdrawSendingConsequence'
              : 'administration.incident.withdrawConsequence',
        )}
        confirmLabel={t(shown === 'mail' ? 'administration.incident.mailConfirm' : 'administration.incident.withdrawConfirm')}
        confirmTone={shown === 'mail' ? 'solid' : 'danger'}
        language={language}
        onConfirm={() => post(shown)}
        onCancel={() => setAsked(null)}
      />
    </div>
  );
}
