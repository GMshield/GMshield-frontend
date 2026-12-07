import 'server-only';

import { errorType } from '../health';
import { logEvent } from '../log';
import { SESSION_COOKIE, sessionFrom } from '../session-cookies';
import { currentSettings } from '../settings';
import { outgoingTraceparent, traceFrom } from '../trace';

import { addClientAddress, addRetryAfter } from './client';

/**
 * The relay of a material's original (Story 8.6 part A), modelled on the export relay: `GET /api/v1/materials/{id}/
 * original` of this site goes to the same path of the backend, and the backend's file streams back.
 *
 * - The material id must be a UUID, else "not found" without reaching the backend. The backend decides everything
 *   else (the owner, whether the material has an original).
 * - Only the service credential, the session of the visitor's cookie as `X-Session-Token`, a `traceparent` and the visitor's
 *   address (Story 9.4) go to the backend; no header of the browser does.
 * - The body is never buffered: the backend's answer streams back. A file comes back with its type (one the backend
 *   answers for an original, else a plain octet stream), its length and its `Content-Disposition` (an attachment), a
 *   refusal as its problem detail; both with `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, and
 *   nothing else of the backend's headers (no `Accept-Ranges`: there is no resumable download).
 *
 * Nothing here reads, logs or keeps any of the file, nor its name.
 */
const UNIT = 'server.originals';

/** A material id as the backend mints it (a UUID); anything else is one nowhere. */
const ID = /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;

/** The types the backend answers an original with; any other is passed on as an octet stream. */
const FILE_TYPES = new Set(['application/pdf', 'text/plain;charset=utf-8', 'text/markdown;charset=utf-8']);
const OCTETS = 'application/octet-stream';
const PROBLEM = 'application/problem+json';
/** An attachment's `Content-Disposition`, as the backend writes it: printable ASCII only, so no header can be added. */
const ATTACHMENT = /^attachment;[\x20-\x7E]{1,4000}$/;

/** What the relay needs to know of the incoming request. */
export type OriginalRequest = {
  readonly headers: Headers;
  readonly signal: AbortSignal;
  /** The visitor's session cookie value, if any. */
  readonly sessionCookie: string | undefined;
};

export type OriginalRelayOptions = {
  /** For tests only. */
  readonly fetch?: typeof globalThis.fetch;
  readonly baseUrl?: string;
};

/** The backend path of a material's original (and, in the browser, the link's address); null for a malformed id. */
export function originalPath(materialId: string): string | null {
  return ID.test(materialId) ? `/api/v1/materials/${materialId}/original` : null;
}

function problem(status: number, category: string, code: string, title: string, traceId: string): Response {
  const body = JSON.stringify({ type: `urn:gmshield:problem:${code}`, title, status, category, code, params: {}, traceId });
  return new Response(body, {
    status,
    headers: { 'Content-Type': PROBLEM, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

/** The headers sent back: the file's type, length and name, or the problem's type; never stored, never sniffed. */
export function originalHeaders(answer: Headers, ok: boolean): Headers {
  const returned = new Headers();
  const given = answer.get('content-type') ?? '';
  const known = FILE_TYPES.has(given.replace(/\s+/g, '').toLowerCase());
  let type = PROBLEM;
  if (ok) {
    type = known ? given : OCTETS;
  }
  returned.set('content-type', type);
  const length = answer.get('content-length');
  if (length !== null && /^\d{1,13}$/.test(length)) {
    returned.set('content-length', length);
  }
  const disposition = answer.get('content-disposition');
  if (ok && disposition !== null && ATTACHMENT.test(disposition)) {
    returned.set('content-disposition', disposition);
  }
  addRetryAfter(returned, answer);
  returned.set('cache-control', 'no-store');
  returned.set('x-content-type-options', 'nosniff');
  return returned;
}

/** Relays the original of the material `materialId` from the backend, as a stream. */
export async function relayOriginal(request: OriginalRequest, materialId: string, options: OriginalRelayOptions = {}): Promise<Response> {
  const trace = traceFrom(request.headers.get('traceparent'));
  const path = originalPath(materialId);
  if (path === null) {
    return problem(404, 'request', 'request.not_found', 'Not found', trace.traceId);
  }
  const settings = currentSettings();
  const send = options.fetch ?? globalThis.fetch;
  const headers = new Headers({ authorization: `Bearer ${settings.frontendCredential}`, traceparent: outgoingTraceparent(trace) });
  addClientAddress(headers, request.headers);
  const token = sessionFrom(request.sessionCookie)?.token;
  if (token !== undefined) {
    headers.set('x-session-token', token);
  }
  let answer: Response;
  try {
    answer = await send(`${options.baseUrl ?? settings.backendUrl}${path}`, {
      method: 'GET',
      headers,
      cache: 'no-store',
      redirect: 'error',
      signal: request.signal,
    });
  } catch (failure) {
    logEvent('WARN', UNIT, 'original.backend_unreachable', trace.traceId, { errorType: errorType(failure) });
    return problem(503, 'server', 'server.unavailable', 'Service unavailable', trace.traceId);
  }
  logEvent('INFO', UNIT, 'original.relayed', trace.traceId, { backendStatus: answer.status });
  return new Response(answer.body, { status: answer.status, headers: originalHeaders(answer.headers, answer.status === 200) });
}

/** The visitor's session cookie name, for the route. */
export { SESSION_COOKIE };
