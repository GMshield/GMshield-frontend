import 'server-only';

import type { NextRequest } from 'next/server';

import { isAllowedHost, isSameOrigin, misdirected, withOriginHeaders } from '@/proxy';

import { callOptions, type CallOptions, type Result } from './accounts';
import { isId, relayProblem } from './conversations';
import { SESSION_COOKIE, sessionFrom } from './session-cookies';
import { traceFrom } from './trace';

/**
 * The relays of a check made before a save (Story 7.5 part B's rule check, Story 7.6 part B's balance check): one start
 * on a campaign and one read by the check's id, each with the visitor's session through the typed client. A request
 * from another origin is refused, an id that is not one answers "not found" without reaching the backend, and no
 * session is `session.required`. A start's body that the route's own reading refuses is `request.invalid`; the backend
 * decides the rest. Its answer goes back as it is: the check's id (202) or the check (200), else its problem detail.
 * Nothing is stored here.
 */

type Context = { readonly params: Promise<{ readonly id: string }> };

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

/** A typed field as the backend takes it. */
export type TypedField = { name: string; value: string };

/** Typed fields `[{name, value}]` of strings, or null when `fields` is not such a list. */
export function typedFields(fields: unknown): TypedField[] | null {
  if (!Array.isArray(fields)) {
    return null;
  }
  const typed: TypedField[] = [];
  for (const field of fields as unknown[]) {
    if (typeof field !== 'object' || field === null) {
      return null;
    }
    const { name, value } = field as Record<string, unknown>;
    if (typeof name !== 'string' || typeof value !== 'string') {
      return null;
    }
    typed.push({ name, value });
  }
  return typed;
}

/** Whether a body's content is a string, null or absent. */
export function isContent(content: unknown): content is string | null | undefined {
  return content === undefined || content === null || typeof content === 'string';
}

/** The id of the route's path, or the refusal that answers the request before the backend is reached. */
async function admitted(request: NextRequest, context: Context, traceId: string): Promise<{ id: string; token: string } | Response> {
  // The proxy has answered this already; the check stays here so the relay never trusts the host on its own.
  if (!isAllowedHost(request)) {
    return misdirected(request, 'server.checks', traceId);
  }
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
  return { id, token };
}

function answered<T>(result: Result<T>, status: number): Response {
  if (result.ok) {
    return Response.json(result.data, { status, headers: HEADERS });
  }
  return Response.json(result.problem, { status: result.status, headers: { ...HEADERS, 'Content-Type': 'application/problem+json' } });
}

/** A check started on the campaign of the route's path, from a body `bodyOf` reads (null: `request.invalid`). */
export async function relayCheckStart<B>(
  request: NextRequest,
  context: Context,
  bodyOf: (body: unknown) => B | null,
  start: (token: string, campaignId: string, body: B, options: CallOptions) => Promise<Result<unknown>>,
): Promise<Response> {
  return withOriginHeaders(await checkStart(request, context, bodyOf, start), request);
}

async function checkStart<B>(
  request: NextRequest,
  context: Context,
  bodyOf: (body: unknown) => B | null,
  start: (token: string, campaignId: string, body: B, options: CallOptions) => Promise<Result<unknown>>,
): Promise<Response> {
  const { traceId } = traceFrom(request.headers.get('traceparent'));
  const admission = await admitted(request, context, traceId);
  if (admission instanceof Response) {
    return admission;
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const typed = typeof body === 'object' && body !== null && !Array.isArray(body) ? bodyOf(body) : null;
  if (typed === null) {
    return relayProblem(400, 'request', 'request.invalid', 'Invalid request', traceId);
  }
  return answered(await start(admission.token, admission.id, typed, callOptions(request.headers)), 202);
}

/** The check of the route's path, read. */
export async function relayCheckRead(
  request: NextRequest,
  context: Context,
  read: (token: string, checkId: string, options: CallOptions) => Promise<Result<unknown>>,
): Promise<Response> {
  return withOriginHeaders(await checkRead(request, context, read), request);
}

async function checkRead(
  request: NextRequest,
  context: Context,
  read: (token: string, checkId: string, options: CallOptions) => Promise<Result<unknown>>,
): Promise<Response> {
  const { traceId } = traceFrom(request.headers.get('traceparent'));
  const admission = await admitted(request, context, traceId);
  if (admission instanceof Response) {
    return admission;
  }
  return answered(await read(admission.token, admission.id, callOptions(request.headers)), 200);
}
