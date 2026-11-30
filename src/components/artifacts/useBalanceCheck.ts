'use client';

import { BALANCE_CHECK_CALLS, type BalanceCheck, type BalanceCheckCalls } from '@/client/balanceCheck';

import { useUnsavedCheck, type UnsavedCheckView } from './useUnsavedCheck';

/** A balance check of a draft not saved yet as the screen holds it ({@link UnsavedCheckView}). */
export type BalanceCheckView = UnsavedCheckView<BalanceCheck>;

/**
 * The balance check of a finished draft before it is saved (Story 7.6 part B), as {@link useUnsavedCheck} runs it:
 * read every second, after 90 s it stops and says it goes on, a 404, 401 or 403 read ends it failed.
 */
export function useBalanceCheck(campaignId: string, calls: BalanceCheckCalls = BALANCE_CHECK_CALLS) {
  return useUnsavedCheck(campaignId, calls);
}
