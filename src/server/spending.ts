import 'server-only';

import { call, type CallOptions, type Result } from './accounts';
import type { components } from './backend/generated/public';

export type Spending = components['schemas']['Spending'];

/** Whether the monthly AI spending ceiling is reached, for any signed-in account (Story 9.10). */
export function readSpending(sessionToken: string, options: CallOptions = {}): Promise<Result<Spending>> {
  return call('spending.read', options, (client) =>
    client.GET('/api/v1/spending', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/** Until when the ceiling is reached, for a page: null when it is not, and when that cannot be read, whatever failed. */
export async function ceilingReachedUntil(sessionToken: string): Promise<string | null> {
  try {
    const spending = await readSpending(sessionToken);
    return spending.ok ? spending.data.ceilingReachedUntil : null;
  } catch {
    return null;
  }
}
