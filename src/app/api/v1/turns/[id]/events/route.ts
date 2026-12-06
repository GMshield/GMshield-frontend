import type { NextRequest } from 'next/server';

import { isAllowedHost, isSameOrigin, misdirected, withOriginHeaders } from '@/proxy';
import { relayTurnEvents } from '@/server/conversations';
import { SESSION_COOKIE, sessionFrom } from '@/server/session-cookies';
import { traceFrom } from '@/server/trace';

/**
 * A turn's answer as server-sent events (Story 2.4), relayed from the backend as a stream
 * (`src/server/conversations.ts`), with `Last-Event-ID` forwarded (or the `lastEventId` query when the header is
 * absent, Story 2.6) and no time limit; leaving aborts the backend request. Node runtime, never cached.
 * `src/proxy.ts` leaves this path alone, so the route refuses a host the site does not serve (421, F13) and the relay
 * checks the origin itself.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

export async function GET(request: NextRequest, context: Context): Promise<Response> {
  return withOriginHeaders(await answer(request, context), request);
}

async function answer(request: NextRequest, context: Context): Promise<Response> {
  if (!isAllowedHost(request)) {
    return misdirected(request, 'server.conversations', traceFrom(request.headers.get('traceparent')).traceId);
  }
  const { id } = await context.params;
  return relayTurnEvents(
    {
      headers: request.headers,
      lastEventId: request.nextUrl.searchParams.get('lastEventId'),
      signal: request.signal,
      sessionToken: sessionFrom(request.cookies.get(SESSION_COOKIE)?.value)?.token ?? null,
      sameOrigin: isSameOrigin(request),
    },
    id,
  );
}
