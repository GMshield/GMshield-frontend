import type { NextRequest } from 'next/server';

import { isSameOrigin } from '@/proxy';
import { createUnsavedRuleCheck, type NewRuleCheck } from '@/server/artifacts';
import { isId, relayProblem } from '@/server/conversations';
import { SESSION_COOKIE, sessionFrom } from '@/server/session-cookies';
import { traceFrom } from '@/server/trace';

/**
 * A check of a rule before it is saved (Story 7.5 part B): `{name, fields: [{name, value}], content}` as the GM is
 * typing it, checked against the campaign's rules in play by the backend through the typed client
 * (`src/server/artifacts.ts`), with the visitor's session. A request from another origin is refused, an id that is not
 * one answers "not found" without reaching the backend, and no session is `session.required`. Anything but a JSON
 * object with a string name, a list of `{name, value}` strings and a string, null or absent content is refused here;
 * the backend decides the rest (the limits, the campaign). Its answer goes back as it is: the check's id (202), or its
 * problem detail. Nothing is stored here.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

/** The body as the backend takes it, or null when it is not one. */
function ruleOf(body: unknown): NewRuleCheck | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }
  const { name, fields, content } = body as Record<string, unknown>;
  if (typeof name !== 'string' || !Array.isArray(fields) || (content !== undefined && content !== null && typeof content !== 'string')) {
    return null;
  }
  const typed: { name: string; value: string }[] = [];
  for (const field of fields as unknown[]) {
    if (typeof field !== 'object' || field === null) {
      return null;
    }
    const { name: fieldName, value } = field as Record<string, unknown>;
    if (typeof fieldName !== 'string' || typeof value !== 'string') {
      return null;
    }
    typed.push({ name: fieldName, value });
  }
  return { name, fields: typed, ...(content === undefined ? {} : { content }) };
}

export async function POST(request: NextRequest, context: Context): Promise<Response> {
  const { traceId } = traceFrom(request.headers.get('traceparent'));
  if (!isSameOrigin(request)) {
    return relayProblem(403, 'request', 'request.cross_origin', 'Cross-origin request refused', traceId);
  }
  const { id } = await context.params;
  if (!isId(id)) {
    return relayProblem(404, 'request', 'request.not_found', 'Not found', traceId);
  }
  const token = sessionFrom(request.cookies.get(SESSION_COOKIE)?.value)?.token;
  if (token === undefined) {
    return relayProblem(401, 'session', 'session.required', 'Session required', traceId);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const rule = ruleOf(body);
  if (rule === null) {
    return relayProblem(400, 'request', 'request.invalid', 'Invalid request', traceId);
  }
  const result = await createUnsavedRuleCheck(token, id, rule, { traceparent: request.headers.get('traceparent') });
  if (result.ok) {
    return Response.json(result.data, { status: 202, headers: HEADERS });
  }
  return Response.json(result.problem, { status: result.status, headers: { ...HEADERS, 'Content-Type': 'application/problem+json' } });
}
