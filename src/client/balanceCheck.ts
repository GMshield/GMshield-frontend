import type { components } from '@/server/backend/generated/public';

import { isCheckState, readCheck, startCheck, type CheckCalls, type CheckReadOf, type CheckStarted } from './unsavedCheck';

/**
 * The browser's side of a balance check made before a draft is saved (Story 7.6 part B), towards this site only: a
 * check of the draft's content is started with `POST /api/v1/campaigns/{id}/balance-checks` and read with
 * `GET /api/v1/balance-checks/{id}` until it is done or failed ({@link startCheck}, {@link readCheck}). Nothing of the
 * check is kept in the browser.
 */

/** A balance check as the relay answers it. */
export type BalanceCheck = components['schemas']['BalanceCheck'];

/** The content as the draft's save confirmation has it: its name, type, fields in order and content. */
export type TypedContent = {
  readonly name: string;
  readonly recordType: string;
  readonly fields: readonly { readonly name: string; readonly value: string }[];
  readonly content: string;
};

export type BalanceCheckRead = CheckReadOf<BalanceCheck>;

/** The calls a check makes, replaceable in tests. */
export type BalanceCheckCalls = CheckCalls<TypedContent, BalanceCheck>;

const OUTCOMES: readonly unknown[] = ['verdict', 'too_few', 'no_level', undefined];
const VERDICTS: readonly unknown[] = ['within', 'above', 'below'];

/** Whether the relay's answer is a balance check. */
function isBalanceCheck(value: unknown): value is BalanceCheck {
  if (!isCheckState(value)) {
    return false;
  }
  const { outcome, level, records, values } = value as Record<string, unknown>;
  return OUTCOMES.includes(outcome) && (level === undefined || typeof level === 'string')
    && Array.isArray(records)
    && records.every((record: unknown) => typeof record === 'object' && record !== null
      && typeof (record as Record<string, unknown>).recordId === 'string'
      && typeof (record as Record<string, unknown>).name === 'string'
      && typeof (record as Record<string, unknown>).reference === 'object')
    && Array.isArray(values)
    && values.every((one: unknown) => typeof one === 'object' && one !== null
      && typeof (one as Record<string, unknown>).name === 'string'
      && VERDICTS.includes((one as Record<string, unknown>).verdict)
      && typeof (one as Record<string, unknown>).explanation === 'string');
}

/** Starts a check of the draft's content in the campaign; answers its id, or the problem the relay answered. */
export function startBalanceCheck(campaignId: string, typed: TypedContent): Promise<CheckStarted> {
  return startCheck(`campaigns/${encodeURIComponent(campaignId)}/balance-checks`, {
    name: typed.name,
    recordType: typed.recordType,
    fields: typed.fields,
    content: typed.content === '' ? null : typed.content,
  });
}

/** Reads a check; the problem the relay answered (404 for one that is not the account's), or "unavailable". */
export function readBalanceCheck(checkId: string, signal?: AbortSignal): Promise<BalanceCheckRead> {
  return readCheck(`balance-checks/${encodeURIComponent(checkId)}`, isBalanceCheck, signal);
}

export const BALANCE_CHECK_CALLS: BalanceCheckCalls = { start: startBalanceCheck, read: readBalanceCheck };
