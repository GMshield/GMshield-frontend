import type { components } from '@/server/backend/generated/public';

import { isCheckState, readCheck, startCheck, type CheckCalls, type CheckReadOf, type CheckStarted } from './unsavedCheck';

/**
 * The browser's side of a rule check made before the rule is saved (Story 7.5 part B), towards this site only: a check
 * of the typed rule is started with `POST /api/v1/campaigns/{id}/rule-checks` and read with `GET /api/v1/rule-checks/{id}`
 * until it is done or failed ({@link startCheck}, {@link readCheck}). Nothing of the check is kept in the browser.
 */

/** A rule check as the relay answers it. */
export type RuleCheck = components['schemas']['RuleCheck'];
export type RuleCheckConflict = components['schemas']['RuleCheckConflict'];

/** The rule as the GM is typing it: its name, its fields in order and its content. */
export type TypedRule = {
  readonly name: string;
  readonly fields: readonly { readonly name: string; readonly value: string }[];
  readonly content: string;
};

export type { CheckStarted };

export type CheckRead = CheckReadOf<RuleCheck>;

/** The calls a check makes, replaceable in tests. */
export type RuleCheckCalls = CheckCalls<TypedRule, RuleCheck>;

/** Whether the relay's answer is a rule check. */
function isRuleCheck(value: unknown): value is RuleCheck {
  if (!isCheckState(value)) {
    return false;
  }
  const { conflicts } = value as { conflicts?: unknown };
  return Array.isArray(conflicts)
    && conflicts.every((conflict: unknown) => typeof conflict === 'object' && conflict !== null
      && typeof (conflict as Record<string, unknown>).recordId === 'string'
      && typeof (conflict as Record<string, unknown>).name === 'string'
      && typeof (conflict as Record<string, unknown>).disagreement === 'string'
      && typeof (conflict as Record<string, unknown>).reference === 'object');
}

/** Starts a check of the typed rule in the campaign; answers its id, or the problem the relay answered. */
export function startRuleCheck(campaignId: string, rule: TypedRule): Promise<CheckStarted> {
  return startCheck(`campaigns/${encodeURIComponent(campaignId)}/rule-checks`,
    { name: rule.name, fields: rule.fields, content: rule.content === '' ? null : rule.content });
}

/** Reads a check; the problem the relay answered (404 for one that is not the account's), or "unavailable". */
export function readRuleCheck(checkId: string, signal?: AbortSignal): Promise<CheckRead> {
  return readCheck(`rule-checks/${encodeURIComponent(checkId)}`, isRuleCheck, signal);
}

export const RULE_CHECK_CALLS: RuleCheckCalls = { start: startRuleCheck, read: readRuleCheck };
