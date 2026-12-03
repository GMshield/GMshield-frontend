import { AllowlistAction, type AllowlistActionProps } from '@/components/AllowlistAction';
import type { TableColumn, TableRow } from '@/components/DataTable';
import { LocalTime } from '@/components/LocalTime';
import { costText, limitCount, storedSize } from '@/limits';
import type { Language, Translate } from '@/messages';
import { ACCOUNT_STATES, ACCOUNT_TIERS, type AdministrationAccount, type AllowlistChange } from '@/server/administration';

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

/** The account's name: its username, or why it has none (its seal failed, or it is being deleted). */
function nameText(account: AdministrationAccount, t: Translate): string {
  return account.username ?? t(account.state === null ? 'administration.accounts.unreadable' : 'administration.accounts.noUsername');
}

/**
 * What the allowlist allows for this account (Story 9.6): adding an active ordinary one, removing an allowlisted one that
 * is not being deleted; null when neither (an unreadable account included).
 */
function allowlistChange(account: AdministrationAccount): AllowlistChange | null {
  if (account.tier === 'ordinary') {
    return account.state === 'active' ? 'add' : null;
  }
  return account.tier === 'allowlisted' && account.state !== null && account.state !== 'deleting' ? 'remove' : null;
}

/** What every row's action shares: whose account is signed in, where the list is, and the Server Action. */
export type RowActions = { readonly me: string; readonly path: string; readonly action: AllowlistActionProps['action'] };

/** An account's row, in the order of {@link accountColumns}. It opens nothing; its last cell acts on the allowlist. */
export function accountRow(account: AdministrationAccount, language: Language, t: Translate, actions: RowActions): TableRow {
  const change = allowlistChange(account);
  const none = t('administration.noAccount');
  return {
    id: account.id,
    cells: [
      nameText(account, t),
      account.tier === null ? none : tierText(account.tier, t),
      account.state === null ? none : stateText(account.state, t),
      <LocalTime key="created" iso={account.createdAt} language={language} year />,
      account.lastActivityAt === null ? none : <LocalTime key="lastActivity" iso={account.lastActivityAt} language={language} year />,
      storedSize(account.storageBytes, language),
      limitCount(account.questions, language),
      costText(account.costNanos, language) ?? none,
      change === null ? null : (
        <AllowlistAction
          // Another action is another control: an open dialog closes instead of turning into the other one.
          key="actions"
          accountId={account.id}
          name={nameText(account, t)}
          self={account.id === actions.me}
          change={change}
          path={actions.path}
          language={language}
          action={actions.action}
        />
      ),
    ],
  };
}
