import type { NextRequest } from 'next/server';

import { SESSION_COOKIE, relayOriginal } from '@/server/backend/original-relay';

/**
 * A material's cleaned original (Story 8.6 part A): the backend's file, relayed as a stream by the original relay
 * (`src/server/backend/original-relay.ts`), so the browser saves it to disk ("Baixar original" is a plain link here).
 * Node runtime, never cached. A GET only: `src/proxy.ts` runs here and sets the site's headers as on every page.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

export async function GET(request: NextRequest, context: Context): Promise<Response> {
  const { id } = await context.params;
  return relayOriginal(
    {
      headers: request.headers,
      signal: request.signal,
      sessionCookie: request.cookies.get(SESSION_COOKIE)?.value,
    },
    id,
  );
}
