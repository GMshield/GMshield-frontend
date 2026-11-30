import type { components } from '@/server/backend/generated/public';

/**
 * The browser's side of a rule check made before the rule is saved (Story 7.5 part B), towards this site only: a check
 * of the typed rule is started with `POST /api/v1/campaigns/{id}/rule-checks` and read with `GET /api/v1/rule-checks/{id}`
 * until it is done or failed. The relays reach the backend; the browser never does, and nothing of the check is kept in
 * the browser.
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

/** The problem used when the relay does not answer or answers something else: the generic "unavailable" text. */
const UNAVAILABLE = { status: 503, category: 'server', code: 'server.unavailable', params: {} } as const;

export type CheckStarted = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly status: number; readonly problem: unknown };

export type CheckRead = { readonly ok: true; readonly check: RuleCheck } | { readonly ok: false; readonly status: number; readonly problem: unknown };

/** The calls a check makes, replaceable in tests. */
export type RuleCheckCalls = {
  readonly start: (campaignId: string, rule: TypedRule) => Promise<CheckStarted>;
  readonly read: (checkId: string, signal?: AbortSignal) => Promise<CheckRead>;
};

/** Whether the relay's answer is a rule check. */
function isRuleCheck(value: unknown): value is RuleCheck {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const check = value as Record<string, unknown>;
  return typeof check.id === 'string' && (check.state === 'pending' || check.state === 'done' || check.state === 'failed')
    && (check.code === undefined || typeof check.code === 'string')
    && (check.version === null || check.version === undefined || Number.isInteger(check.version))
    && Array.isArray(check.conflicts)
    && check.conflicts.every((conflict: unknown) => typeof conflict === 'object' && conflict !== null
      && typeof (conflict as Record<string, unknown>).recordId === 'string'
      && typeof (conflict as Record<string, unknown>).name === 'string'
      && typeof (conflict as Record<string, unknown>).disagreement === 'string'
      && typeof (conflict as Record<string, unknown>).reference === 'object');
}

/** Starts a check of the typed rule in the campaign; answers its id, or the problem the relay answered. */
export async function startRuleCheck(campaignId: string, rule: TypedRule): Promise<CheckStarted> {
  try {
    const response = await fetch(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/rule-checks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: rule.name, fields: rule.fields, content: rule.content === '' ? null : rule.content }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 202 && typeof (body as { id?: unknown } | null)?.id === 'string') {
      return { ok: true, id: (body as { id: string }).id };
    }
    return { ok: false, status: response.status, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, status: UNAVAILABLE.status, problem: UNAVAILABLE };
  }
}

/** Reads a check; the problem the relay answered (404 for one that is not the account's), or "unavailable". */
export async function readRuleCheck(checkId: string, signal?: AbortSignal): Promise<CheckRead> {
  try {
    const response = await fetch(`/api/v1/rule-checks/${encodeURIComponent(checkId)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 200 && isRuleCheck(body)) {
      return { ok: true, check: body };
    }
    return { ok: false, status: response.status === 200 ? UNAVAILABLE.status : response.status, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, status: UNAVAILABLE.status, problem: UNAVAILABLE };
  }
}

export const RULE_CHECK_CALLS: RuleCheckCalls = { start: startRuleCheck, read: readRuleCheck };
