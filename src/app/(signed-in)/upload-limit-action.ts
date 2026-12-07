'use server';

import { accountUsage } from '@/server/accounts';
import { currentSessionToken } from '@/server/session-cookies';

/**
 * The largest file the account may send, in bytes, for the guided upload's first step (Story 9.3), read each time it
 * opens so that a change of tier applies at once. Null for an account without limits, and when it cannot be read: the
 * backend then decides.
 */
export async function fileLimitAction(): Promise<number | null> {
  const token = await currentSessionToken();
  if (token === null) {
    return null;
  }
  const usage = await accountUsage(token);
  return usage.ok && !usage.data.unlimited ? usage.data.fileBytes : null;
}
