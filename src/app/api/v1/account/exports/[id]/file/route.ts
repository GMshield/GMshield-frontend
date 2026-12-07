import type { NextRequest } from 'next/server';

import { SESSION_COOKIE, relayDataExport } from '@/server/backend/data-export-relay';

/**
 * The account's data export (Story 8.6 part B): the backend's ZIP archive, relayed as a stream by the data export relay
 * (`src/server/backend/data-export-relay.ts`), so the browser saves it to disk ("Baixar exportação" is a plain link
 * here). Node runtime, never cached. A GET only: `src/proxy.ts` runs here and sets the site's headers as on every page.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

export async function GET(request: NextRequest, context: Context): Promise<Response> {
  const { id } = await context.params;
  return relayDataExport(
    {
      headers: request.headers,
      signal: request.signal,
      sessionCookie: request.cookies.get(SESSION_COOKIE)?.value,
    },
    id,
  );
}

/**
 * A HEAD is refused (405, `Allow: GET`): Next.js would answer it by running the GET, and a complete GET removes the
 * export in the backend, though nobody received it.
 */
export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } });
}
