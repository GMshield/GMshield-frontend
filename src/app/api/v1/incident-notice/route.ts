import type { NextRequest } from 'next/server';

import { isSameOrigin } from '@/proxy';
import { callOptions } from '@/server/accounts';
import { relayProblem } from '@/server/conversations';
import { readIncidentNotice } from '@/server/incident-notice';
import { SESSION_COOKIE, sessionFrom } from '@/server/session-cookies';
import { traceFrom } from '@/server/trace';

/**
 * The security-incident notice shown now (Story 10.3), read from the backend with the visitor's session, for the line
 * at the top of every signed-in screen. A request from another origin is refused, and no session is `session.required`.
 * Never stored.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(request: NextRequest): Promise<Response> {
  const { traceId } = traceFrom(request.headers.get('traceparent'));
  if (!isSameOrigin(request)) {
    return relayProblem(403, 'request', 'request.cross_origin', 'Cross-origin request refused', traceId);
  }
  const token = sessionFrom(request.cookies.get(SESSION_COOKIE)?.value)?.token;
  if (token === undefined) {
    return relayProblem(401, 'session', 'session.required', 'Session required', traceId);
  }
  const result = await readIncidentNotice(token, callOptions(request.headers));
  if (result.ok) {
    return Response.json(result.data, { status: 200, headers: HEADERS });
  }
  return Response.json(result.problem, { status: result.status, headers: { ...HEADERS, 'Content-Type': 'application/problem+json' } });
}
