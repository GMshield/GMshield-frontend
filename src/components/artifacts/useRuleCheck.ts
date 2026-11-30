'use client';

import { RULE_CHECK_CALLS, type RuleCheck, type RuleCheckCalls } from '@/client/ruleCheck';

import { CHECK_PATIENCE_MS, CHECK_POLL_MS, useUnsavedCheck, type UnsavedCheckView } from './useUnsavedCheck';

export { checkIdOf } from './useUnsavedCheck';

/** How often a pending check is read again (Story 7.5 part B). */
export const RULE_CHECK_POLL_MS = CHECK_POLL_MS;
/** How long a check is read before the screen stops and says it goes on (Story 7.5 part B). */
export const RULE_CHECK_PATIENCE_MS = CHECK_PATIENCE_MS;

/** A check of a rule not saved yet as the screen holds it ({@link UnsavedCheckView}). */
export type CheckView = UnsavedCheckView<RuleCheck>;

/**
 * The check of a rule before it is saved (Story 7.5 part B), shared by a draft's save confirmation and the hand-written
 * form, as {@link useUnsavedCheck} runs it. `onId` hears the newest check's id (null when there is none).
 */
export function useRuleCheck(campaignId: string, onId?: (id: string | null) => void, calls: RuleCheckCalls = RULE_CHECK_CALLS) {
  return useUnsavedCheck(campaignId, calls, onId);
}
