import type { ListRow } from '@/components/ItemList';
import type { Translate } from '@/messages';
import type { AuditItem } from '@/server/administration';

/** The actions the interface has words for, each with its message's key; any other is shown as its code. */
const ACTIONS = {
  'account.allowlisted': 'accountAllowlisted',
  'account.allowlist_removed': 'accountAllowlistRemoved',
  'account.blocked': 'accountBlocked',
  'account.unblocked': 'accountUnblocked',
  'account.confirmed': 'accountConfirmed',
  'account.google_linked': 'accountGoogleLinked',
  'account.email_changed': 'accountEmailChanged',
  'account.password_changed': 'accountPasswordChanged',
  'account.password_reset': 'accountPasswordReset',
  'account.deletion_requested': 'accountDeletionRequested',
  'account.deletion_replayed': 'accountDeletionReplayed',
  'session.token_reused': 'sessionTokenReused',
} as const;
type KnownAction = keyof typeof ACTIONS;

export const KNOWN_ACTIONS = Object.keys(ACTIONS) as readonly KnownAction[];

/**
 * What a user does to their own account: without an actor, such an entry is from before the log kept one (contract
 * 1.78.0). Any other entry without an actor is the system's.
 */
const OWN_ACTIONS: ReadonlySet<string> = new Set<KnownAction>([
  'account.confirmed',
  'account.google_linked',
  'account.email_changed',
  'account.password_changed',
  'account.password_reset',
  'account.deletion_requested',
]);

const atInstallation = (item: AuditItem) => item.details.source === 'installation';

/** An action in words, or its code when it has none. */
export function actionText(action: string, t: Translate): string {
  return Object.hasOwn(ACTIONS, action) ? t(`administration.actions.${ACTIONS[action as KnownAction]}`) : action;
}

function whatText(item: AuditItem, t: Translate): string {
  return item.action === 'account.allowlisted' && atInstallation(item) ? t('administration.allowlistedAtInstallation') : actionText(item.action, t);
}

function whoText(item: AuditItem, t: Translate): string {
  if (item.actorId !== null) {
    return item.actorUsername ?? t('administration.deleted');
  }
  if (atInstallation(item)) {
    return t('administration.installation');
  }
  return OWN_ACTIONS.has(item.action) ? t('administration.unrecorded') : t('administration.system');
}

function accountText(item: AuditItem, t: Translate): string {
  return item.accountId === null ? t('administration.noAccount') : (item.accountUsername ?? t('administration.deleted'));
}

/** An entry's row: what happened, then when, who did it and which account it concerns. It opens nothing. */
export function auditRow(item: AuditItem, t: Translate): ListRow {
  return {
    id: item.id,
    label: whatText(item, t),
    time: item.at,
    detail: t('administration.detail', { who: whoText(item, t), account: accountText(item, t) }),
    href: null,
    state: null,
  };
}
