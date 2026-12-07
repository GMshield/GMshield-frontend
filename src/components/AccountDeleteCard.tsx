import type { AccountDeleteState } from '@/app/(signed-in)/account/form-state';
import { translator, type Language } from '@/messages';

import styles from './AccountDeleteCard.module.css';
import { AccountDeleteDialog, type AccountDeletionCounts } from './AccountDeleteDialog';
import { Card } from './PageHeader';
import { PillButton } from './PillButton';

export type AccountDeleteCardProps = {
  /**
   * Whether the page was opened as `/account?delete=confirm` (back from the fresh sign-in): then the confirmation opens
   * at once, with the counts (null when they could not be read). Undefined: no confirmation, and no counts were asked for.
   */
  readonly confirm?: { readonly counts: AccountDeletionCounts | null };
  /** "Excluir conta" here and "Entrar de novo" in the confirmation: the Server Action that starts the fresh sign-in. */
  readonly startAction: () => Promise<void>;
  /** "Excluir conta" in the confirmation: the Server Action that deletes the account. */
  readonly deleteAction: (previous: AccountDeleteState) => Promise<AccountDeleteState>;
  readonly language: Language;
};

/**
 * The "Excluir conta" card of `/account` (Story 8.7), the last before the documents: it says the account and everything
 * in it go for good, within 24 hours, with no undo, and that the user signs in again first. Its one action is an
 * outlined danger pill in a plain form, so it works without JavaScript: it signs the user out to sign in again, and the
 * sign-in comes back to `/account?delete=confirm`, where {@link AccountDeleteDialog} opens.
 */
export function AccountDeleteCard({ confirm, startAction, deleteAction, language }: AccountDeleteCardProps) {
  const t = translator(language);
  return (
    <Card heading={t('account.delete.heading')} headingId="account-delete">
      <div className={styles.body}>
        <p className={styles.lead}>{t('account.delete.lead')}</p>
        <p className={styles.lead}>{t('account.delete.exportFirst')}</p>
        <p className={styles.lead}>{t('account.delete.reauthenticateLead')}</p>
        <form action={startAction} className={styles.form}>
          <PillButton type="submit" variant="danger" data-account-delete="">
            {t('account.delete.start')}
          </PillButton>
        </form>
      </div>
      {confirm === undefined ? null : (
        <AccountDeleteDialog counts={confirm.counts} language={language} deleteAction={deleteAction} startAction={startAction} />
      )}
    </Card>
  );
}
