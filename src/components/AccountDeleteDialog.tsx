'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useActionState, useId, useState } from 'react';

import { INITIAL_ACCOUNT_DELETE, type AccountDeleteState } from '@/app/(signed-in)/account/form-state';
import { translator, type Language, type Translate } from '@/messages';

import styles from './AccountDeleteCard.module.css';
import { ConfirmationDialog } from './ConfirmationDialog';
import { PillButton } from './PillButton';

/** What goes with the account, as the backend counted it (`GET /api/v1/account/deletion`, contract 1.77.0). */
export type AccountDeletionCounts = {
  readonly systems: number;
  readonly campaigns: number;
  readonly materials: number;
  readonly artifacts: number;
  readonly conversations: number;
  readonly rolls: number;
};

/** The order the dialog names them in. */
const KINDS = ['systems', 'campaigns', 'materials', 'artifacts', 'conversations', 'rolls'] as const;
type Kind = (typeof KINDS)[number];

/** Where the page goes when the confirmation is cancelled: the same page, without `?delete=confirm`. */
const ACCOUNT_PATH = '/account';

/** "1 campanha" or "{n} campanhas": the one form for one, the other for any other count. */
function counted(t: Translate, language: Language, kind: Kind, count: number): string {
  return count === 1
    ? t(`account.delete.${kind}One`)
    : t(`account.delete.${kind}Other`, { count: new Intl.NumberFormat(language).format(count) });
}

/**
 * The dialog's consequence (Story 8.7): each kind the account holds, with its count, a zero count left out; with
 * nothing at all, that the account holds nothing yet; without counts (they could not be read), the same in words.
 */
export function accountDeletionConsequence(t: Translate, language: Language, counts: AccountDeletionCounts | null): string {
  if (counts === null) {
    return t('account.delete.unknown');
  }
  const named = KINDS.filter((kind) => counts[kind] > 0).map((kind) => counted(t, language, kind, counts[kind]));
  if (named.length === 0) {
    return t('account.delete.empty');
  }
  return t('account.delete.consequence', { items: new Intl.ListFormat(language, { type: 'conjunction' }).format(named) });
}

export type AccountDeleteDialogProps = {
  readonly counts: AccountDeletionCounts | null;
  readonly language: Language;
  readonly deleteAction: (previous: AccountDeleteState) => Promise<AccountDeleteState>;
  /** "Entrar de novo" after a sign-in grown too old: the card's own action, which starts a fresh sign-in. */
  readonly startAction: () => Promise<void>;
};

/**
 * The confirmation of "Excluir conta" (Story 8.7), open as soon as `/account?delete=confirm` loads: "Excluir conta?",
 * what goes with its counts, "Cancelar" and the filled danger "Excluir conta". Confirming runs the delete, which leaves
 * for the sign-in screen once the account is deleted; a refusal stays in the dialog as an alert, with "Entrar de novo"
 * when the sign-in is older than the backend's window. "Cancelar" or Esc closes it and drops `?delete=confirm` from the
 * address. The confirmation cannot be pressed again while the delete runs or after the sign-in was found too old.
 */
export function AccountDeleteDialog({ counts, language, deleteAction, startAction }: AccountDeleteDialogProps) {
  const t = translator(language);
  const router = useRouter();
  const alertId = useId();
  const [open, setOpen] = useState(true);
  const [state, dispatch, pending] = useActionState(deleteAction, INITIAL_ACCOUNT_DELETE);
  return (
    <ConfirmationDialog
      open={open}
      title={t('account.delete.title')}
      consequence={accountDeletionConsequence(t, language, counts)}
      confirmLabel={t('account.delete.confirm')}
      language={language}
      confirmDisabled={pending || state.reauthenticate}
      confirmDescribedBy={state.error === null ? undefined : alertId}
      onConfirm={() => startTransition(() => dispatch())}
      onCancel={() => {
        // While the delete runs it cannot be called back: closing would only hide it.
        if (pending) {
          return;
        }
        setOpen(false);
        router.replace(ACCOUNT_PATH, { scroll: false });
      }}
    >
      {state.error === null ? null : (
        <div className={styles.refusal}>
          <p id={alertId} role="alert" className={styles.error}>
            {state.error}
          </p>
          {state.reauthenticate ? (
            <form action={startAction} className={styles.again}>
              <PillButton type="submit" data-account-reauthenticate="">
                {t('account.delete.signInAgain')}
              </PillButton>
            </form>
          ) : null}
        </div>
      )}
    </ConfirmationDialog>
  );
}
