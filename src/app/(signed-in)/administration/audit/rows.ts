import type { ListRow } from '@/components/ItemList';
import { limitText, reasonText } from '@/components/BlockDetails';
import type { Language, Translate } from '@/messages';
import type { AuditItem } from '@/server/administration';
import { isSettingName, settingText } from '@/setting-values';

/** The actions the interface has words for, each with its message's key; any other is shown as its code. */
const ACTIONS = {
  'account.allowlisted': 'accountAllowlisted',
  'account.allowlist_removed': 'accountAllowlistRemoved',
  'account.blocked': 'accountBlocked',
  'account.unblocked': 'accountUnblocked',
  'account.blocked_automatically': 'accountBlockedAutomatically',
  'account.block_ended': 'accountBlockEnded',
  'account.block_kept': 'accountBlockKept',
  'account.confirmed': 'accountConfirmed',
  'account.google_linked': 'accountGoogleLinked',
  'account.email_changed': 'accountEmailChanged',
  'account.password_changed': 'accountPasswordChanged',
  'account.password_reset': 'accountPasswordReset',
  'account.terms_accepted': 'accountTermsAccepted',
  'account.deletion_requested': 'accountDeletionRequested',
  'account.deletion_replayed': 'accountDeletionReplayed',
  'session.token_reused': 'sessionTokenReused',
  'setting.changed': 'settingChanged',
  'incident.published': 'incidentPublished',
  'incident.mail_started': 'incidentMailStarted',
  'incident.mail_finished': 'incidentMailFinished',
  'incident.withdrawn': 'incidentWithdrawn',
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

/** A time kept as epoch milliseconds, the only form an entry's details allow. */
function moment(value: unknown): string | null {
  const date = typeof value === 'number' ? new Date(value) : null;
  return date === null || Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Why and until when an account was blocked automatically, and the last events (Story 9.8); nothing for other entries. */
function blockText({ action, details }: AuditItem, t: Translate): Pick<ListRow, 'moments'> {
  if (action !== 'account.blocked_automatically') {
    return {};
  }
  const limit = limitText(details.limit, t);
  const reason = reasonText(details.kind, details.count, t);
  const ends = moment(details.endsAt);
  const events = Array.from({ length: 10 }, (_, index) => moment(details[`event${index + 1}`])).filter((at) => at !== null);
  return {
    moments: [
      { label: limit === null ? reason : `${reason} ${t('administration.lastLimit', { limit })}`, times: [] },
      ...(ends === null ? [] : [{ label: t('administration.blockedUntil'), times: [ends] }]),
      ...(events.length === 0 ? [] : [{ label: t('administration.lastEvents'), times: events }]),
    ],
  };
}

/** Which setting changed, from what to what (Story 9.9); a value absent is no ceiling. Nothing for other entries. */
function settingChange({ action, details }: AuditItem, language: Language, t: Translate): Pick<ListRow, 'moments'> {
  if (action !== 'setting.changed' || !isSettingName(details.name)) {
    return {};
  }
  const { name } = details;
  const said = (value: unknown) => settingText(name, typeof value === 'number' ? value : null, language, t);
  return {
    moments: [
      { label: t('administration.settingChange', { setting: t(`administration.limits.names.${name}`), old: said(details.old), new: said(details.new) }), times: [] },
    ],
  };
}

/** An entry's row: what happened, then when, who did it and which account it concerns. It opens nothing. */
export function auditRow(item: AuditItem, language: Language, t: Translate): ListRow {
  return {
    id: item.id,
    label: whatText(item, t),
    time: item.at,
    detail: t('administration.detail', { who: whoText(item, t), account: accountText(item, t) }),
    href: null,
    state: null,
    ...blockText(item, t),
    ...settingChange(item, language, t),
  };
}
