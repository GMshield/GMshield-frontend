import { AccountActions, type AccountActionsProps } from '@/components/AccountActions';
import type { TableColumn, TableRow } from '@/components/DataTable';
import { LocalTime } from '@/components/LocalTime';
import { costText, limitCount, storedSize } from '@/limits';
import type { Language, Translate } from '@/messages';
import { ACCOUNT_STATES, ACCOUNT_TIERS, type AdministrationAccount } from '@/server/administration';

const NUMERIC: ReadonlySet<string> = new Set(['storage', 'questions', 'cost']);
const COLUMNS = ['username', 'tier', 'state', 'created', 'lastActivity', 'storage', 'questions', 'cost', 'actions'] as const;

/** The columns of the accounts, one per value. */
export function accountColumns(t: Translate): readonly TableColumn[] {
  return COLUMNS.map((key) => ({ key, label: t(`administration.accounts.columns.${key}`), numeric: NUMERIC.has(key) }));
}

/** A tier in words, or as it came when it has none. */
export function tierText(tier: string, t: Translate): string {
  const known = ACCOUNT_TIERS.find((value) => value === tier);
  return known === undefined ? tier : t(`account.tiers.${known}`);
}

/** A state in words, or as it came when it has none. */
export function stateText(state: string, t: Translate): string {
  const known = ACCOUNT_STATES.find((value) => value === state);
  return known === undefined ? state : t(`administration.accounts.states.${known}`);
}

/** The state of an account; one blocked automatically says so (Story 9.8). */
function rowStateText({ state, automaticBlock }: AdministrationAccount, t: Translate): string {
  if (state === null) {
    return t('administration.noAccount');
  }
  return automaticBlock === null ? stateText(state, t) : t('administration.accounts.blockedAutomatically');
}

/** The account's name: its username, or why it has none (its seal failed, or it is being deleted). */
function nameText(account: AdministrationAccount, t: Translate): string {
  return account.username ?? t(account.state === null ? 'administration.accounts.unreadable' : 'administration.accounts.noUsername');
}

/** What applies to an account of each tier, by its state (Stories 9.6 and 9.7), in the menu's order. */
const CHANGES: Readonly<Record<string, Readonly<Record<string, AccountActionsProps['changes']>>>> = {
  ordinary: { active: ['add', 'block', 'delete'], unconfirmed: ['delete'], blocked: ['unblock', 'delete'] },
  allowlisted: { active: ['remove'], unconfirmed: ['remove'], blocked: ['unblock', 'remove'] },
};

/** None for an account being deleted, an unreadable one, or a tier or state without a name here. */
function changesFor({ tier, state }: AdministrationAccount): AccountActionsProps['changes'] {
  return (tier === null || state === null ? undefined : CHANGES[tier]?.[state]) ?? [];
}

/** What every row's actions share: whose account is signed in, where the list is, and the Server Actions. */
export type RowActions = { readonly me: string } & Pick<AccountActionsProps, 'path' | 'action' | 'signInAgain'>;

/** An account's row, in the order of {@link accountColumns}. It opens nothing; its last cell acts on the account. */
export function accountRow(account: AdministrationAccount, language: Language, t: Translate, actions: RowActions): TableRow {
  const none = t('administration.noAccount');
  return {
    id: account.id,
    cells: [
      nameText(account, t),
      account.tier === null ? none : tierText(account.tier, t),
      rowStateText(account, t),
      <LocalTime key="created" iso={account.createdAt} language={language} year />,
      account.lastActivityAt === null ? none : <LocalTime key="lastActivity" iso={account.lastActivityAt} language={language} year />,
      storedSize(account.storageBytes, language),
      limitCount(account.questions, language),
      costText(account.costNanos, language) ?? none,
      // Also without an action: an open dialog stays when the list is read again and the row has none left.
      <AccountActions
        key="actions"
        accountId={account.id}
        name={nameText(account, t)}
        self={account.id === actions.me}
        changes={changesFor(account)}
        automaticBlock={account.automaticBlock}
        path={actions.path}
        language={language}
        action={actions.action}
        signInAgain={actions.signInAgain}
      />,
    ],
  };
}
