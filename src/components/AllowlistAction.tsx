'use client';

import { startTransition, useActionState, useState } from 'react';

import { translator, type Language } from '@/messages';

import styles from './AllowlistAction.module.css';
import { ConfirmationDialog } from './ConfirmationDialog';
import { PillButton } from './PillButton';

/** What the change left to say: the text of the backend's refusal, or nothing. */
export type AllowlistActionState = { readonly error: string | null };

const INITIAL: AllowlistActionState = { error: null };

export type AllowlistActionProps = {
  readonly accountId: string;
  /** The account's name in the list, for the button's name and the dialog's title. */
  readonly name: string;
  /** Whether it is the account signed in: removing it says so. */
  readonly self: boolean;
  readonly change: 'add' | 'remove';
  /** The list's address with its filters and page, to come back to. */
  readonly path: string;
  readonly language: Language;
  readonly action: (previous: AllowlistActionState, form: FormData) => Promise<AllowlistActionState>;
};

/**
 * The one action of an account's row (Story 9.6): it opens a confirmation that says what changes for the account, and
 * posts to the Server Action. A refusal shows under the button as an alert.
 */
export function AllowlistAction({ accountId, name, self, change, path, language, action }: AllowlistActionProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL);
  const [confirming, setConfirming] = useState(false);
  // What the dialog was opened for: it stays so if the list is read again meanwhile and the row's action turns round.
  const [asked, setAsked] = useState(change);
  const label = t(`administration.accounts.allowlist.${change}`);
  const consequence = asked === 'remove' && self ? 'removeSelf' : asked;
  const confirm = () => {
    setConfirming(false);
    const data = new FormData();
    data.set('id', accountId);
    data.set('change', asked);
    data.set('path', path);
    startTransition(() => formAction(data));
  };
  return (
    <div className={styles.actions}>
      {/* aria-disabled, not disabled, while it runs: the dialog gives focus back here. */}
      <PillButton
        variant={change === 'add' ? 'default' : 'danger'}
        className={styles.button}
        aria-label={`${label}: ${name}`}
        aria-haspopup="dialog"
        aria-disabled={pending}
        pending={pending}
        onClick={() => {
          if (!pending) {
            setAsked(change);
            setConfirming(true);
          }
        }}
      >
        {label}
      </PillButton>
      {state.error === null || pending ? null : (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
      <ConfirmationDialog
        open={confirming}
        title={t(`administration.accounts.allowlist.${asked}Title`, { name })}
        consequence={t(`administration.accounts.allowlist.${consequence}Consequence`)}
        confirmLabel={t(`administration.accounts.allowlist.${asked}Confirm`)}
        confirmTone={asked === 'add' ? 'solid' : 'danger'}
        language={language}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
