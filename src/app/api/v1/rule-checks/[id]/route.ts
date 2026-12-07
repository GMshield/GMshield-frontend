import type { NextRequest } from 'next/server';

import { getRuleCheck } from '@/server/artifacts';
import { relayCheckRead } from '@/server/check-relay';

/**
 * A rule check of the account (Story 7.5 part B), read from the backend through the typed client with the visitor's
 * session, as {@link relayCheckRead} relays it: its state and, once done, its conflicts with their source references.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

export async function GET(request: NextRequest, context: Context): Promise<Response> {
  return relayCheckRead(request, context, getRuleCheck);
}
