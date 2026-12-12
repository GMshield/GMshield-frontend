import { NextResponse, type NextRequest } from 'next/server';

import { problemFields } from '@/messages';
import { callOptions, renewSession } from '@/server/accounts';
import { logEvent } from '@/server/log';
import { enforcedHosts } from '@/server/settings';
import { PATH_HEADER, SESSION_COOKIE, due, endedPath, sessionCookieFor, sessionFrom } from '@/server/session-cookies';
import { outgoingTraceparent, parseTraceparent, traceFrom } from '@/server/trace';

/**
 * Runs before every request except Next.js's own static files:
 *
 * - first, answers 421 `request.misdirected` when `GMSHIELD_ALLOWED_HOSTS` is set and the request's `Host` is not in it
 *   (outside test mode; security report F13), so that nothing below trusts a host the site does not serve;
 * - refuses POST, PUT, PATCH and DELETE that do not come from the site's own origin (403); Google's
 *   redirect to `/auth/google/callback` is a GET, so it passes;
 * - renews the session token once its renew-after time has passed (Story 1.10), before the page, route
 *   or action runs, so that it sees the new token, and sets the new cookie on the answer. Only a
 *   document visit or a Server Action renews (see {@link renewsFor}); router fetches and prefetches
 *   pass through unchanged. Another renewal that came first, a backend that does not answer, or one
 *   that refuses for the request rate (Story 9.4) leaves the token as it is; an ended session sends a document visit (but not one to `/`, the
 *   landing page, Story 10.1) to `/sign-in/ended` with the path to come back to, and lets any other request go on to meet the backend's answer itself;
 * - sets a Content-Security-Policy that allows the site's own origin only (and WebAssembly, for the upload's hash), with a new nonce per
 *   request for the inline scripts and styles Next.js writes (it reads the nonce from the request's
 *   `Content-Security-Policy` header), and lets a form's redirect reach Google's sign-in;
 * - marks every answer `Cache-Control: no-store`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy`
 *   `same-origin`, and, when the request came over HTTPS (`X-Forwarded-Proto`), `Strict-Transport-Security` (F13);
 * - gives the request a valid `traceparent`, so the page or route logs and forwards the same trace;
 * - names the requested path and query in `x-gmshield-path`, replacing any value the browser sent, so the
 *   signed-in layout knows where to come back to after an ended or renewed session (Story 1.11).
 *
 * It does not run on `/api/v1/uploads/**` (Story 1.13, see {@link config}): when a proxy runs, Next.js keeps a copy of
 * up to 10 MB of the request body in memory, and an upload part is 64 MiB. That route checks the origin itself with
 * {@link isSameOrigin}, and sets `no-store` on its answers. Nor on `/api/v1/turns/{id}/events` (Story 2.4), a turn's
 * event stream, which stays open while the answer is written: that relay checks the origin and sets `no-store` too.
 * Both answer {@link misdirected} first, as the proxy does.
 */
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Set on every answer of the proxy, beside the Content-Security-Policy and `no-store`. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  // F13: no other site's window keeps a handle on this one, and no other site embeds its answers. Google's sign-in is a
  // full-page redirect, not a popup, so it needs no opener.
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Six months, as Cloudflare's own HSTS (LAUNCH-READINESS D5); no `includeSubDomains`, no `preload`. */
export const STRICT_TRANSPORT_SECURITY = 'max-age=15552000';

export function contentSecurityPolicy(nonce: string, development: boolean): string {
  // 'wasm-unsafe-eval' lets the page compile WebAssembly, and nothing else: the whole-file SHA-256 of an upload
  // runs in hash-wasm (Story 1.13), which a real browser refuses without it (found in Story 1.14). JavaScript eval
  // stays blocked outside development.
  const scripts = `'self' 'nonce-${nonce}' 'wasm-unsafe-eval'${development ? " 'unsafe-eval'" : ''}`;
  return [
    "default-src 'self'",
    `script-src ${scripts}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-src 'self'",
    "child-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // The sign-in form posts to /sign-in/google, which answers with a redirect to Google's sign-in.
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * The origin the browser sees for this site. Behind a proxy that ends TLS (the planned tunnel),
 * `X-Forwarded-Proto` gives the scheme. A cross-site page cannot set either header without a
 * CORS preflight, which this site never grants.
 */
export function siteOrigin(request: NextRequest): string {
  const forwarded = forwardedProto(request);
  const scheme = forwarded === 'http' || forwarded === 'https' ? forwarded : request.nextUrl.protocol.replace(/:$/, '');
  const host = request.headers.get('host') ?? request.nextUrl.host;
  return `${scheme}://${host}`.toLowerCase();
}

/** The first `X-Forwarded-Proto` value, lower case: the scheme the visitor used, behind a proxy that ends TLS. */
function forwardedProto(request: NextRequest): string | undefined {
  return request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
}

/**
 * Whether the request's `Host` is one the site serves (F13): always when `GMSHIELD_ALLOWED_HOSTS` is unset or in test
 * mode, else only an exact entry of it, compared in lower case. A request without `Host` is not.
 */
export function isAllowedHost(request: NextRequest): boolean {
  const hosts = enforcedHosts();
  if (hosts === null) {
    return true;
  }
  const host = request.headers.get('host')?.toLowerCase();
  return host !== undefined && hosts.includes(host);
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * What kind of `Host` was refused, without any of its value: `missing`, `ip` (an IPv4 or bracketed IPv6 address),
 * `port-not-listed` (a listed name on another port, or none) or `name-not-listed`.
 */
export function refusedHostClass(host: string | null, hosts: readonly string[]): string {
  if (host === null || host === '') {
    return 'missing';
  }
  const lower = host.toLowerCase();
  const name = lower.replace(/:\d*$/, '');
  if (lower.startsWith('[') || IPV4.test(name)) {
    return 'ip';
  }
  return hosts.some((entry) => entry.replace(/:\d+$/, '') === name) ? 'port-not-listed' : 'name-not-listed';
}

/** The 421 problem detail for a `Host` the site does not serve (F13), logged with its path and kind, never the host. */
export function misdirected(request: NextRequest, unit: string, traceId: string): NextResponse {
  logEvent('WARN', unit, 'request.refused', traceId, {
    method: request.method,
    reason: 'request.misdirected',
    path: request.nextUrl.pathname,
    host: refusedHostClass(request.headers.get('host'), enforcedHosts() ?? []),
  });
  return NextResponse.json(
    {
      type: 'urn:gmshield:problem:request.misdirected',
      title: 'Misdirected request',
      status: 421,
      category: 'request',
      code: 'request.misdirected',
      params: {},
      traceId,
    },
    { status: 421, headers: { 'Content-Type': 'application/problem+json', 'Cache-Control': 'no-store', ...SECURITY_HEADERS } },
  );
}

/** Same origin only from an allowed host (F13): the site's origin is built from the `Host` header. */
export function isSameOrigin(request: NextRequest): boolean {
  if (!isAllowedHost(request)) {
    return false;
  }
  const origin = request.headers.get('origin');
  if (origin !== null) {
    return origin.toLowerCase() === siteOrigin(request);
  }
  return request.headers.get('sec-fetch-site') === 'same-origin';
}

function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
}

/**
 * Where the proxy never renews: sign-in and Google's return, password sign-up and its confirmation link (Story 8.1),
 * password recovery and its link (Story 8.3), the email-change link (Story 8.4 part B; `/confirm` does not cover
 * `/confirm-email`), the health check, and the renewal route itself.
 */
export const NO_RENEWAL_PATHS: readonly string[] = [
  '/sign-in',
  '/sign-up',
  '/confirm',
  '/forgot-password',
  '/reset-password',
  '/confirm-email',
  '/auth',
  '/api/health',
  '/session/renew',
];

export function renewsOn(pathname: string): boolean {
  return !NO_RENEWAL_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/** What the renewal decided: a new cookie value with its options, an ended session, or nothing to do. */
type Renewal =
  | { readonly kind: 'renewed'; readonly cookie: ReturnType<typeof sessionCookieFor> }
  | { readonly kind: 'ended' }
  | { readonly kind: 'unchanged' };

/*
 * Which requests renew or are redirected. Next.js removes its own router headers (`rsc`,
 * `next-router-prefetch`, `next-router-state-tree`, ...) from the request before the proxy runs, so
 * they cannot tell a router fetch from a page. The browser's `Sec-Fetch-Dest` and Next.js's
 * `Next-Action` reach the proxy, so the kinds are told apart by those.
 */

/**
 * A document visit: a GET or HEAD the browser loads as a page (`Sec-Fetch-Dest: document`), not a
 * speculative load. Without a `Sec-Fetch-Dest` header (an older browser), every GET or HEAD counts as one. Router RSC fetches and
 * prefetches are `fetch` calls (`Sec-Fetch-Dest: empty`), so they are not.
 */
export function isDocumentVisit(request: NextRequest): boolean {
  if ((request.method !== 'GET' && request.method !== 'HEAD') || isSpeculative(request)) {
    return false;
  }
  const destination = request.headers.get('sec-fetch-dest');
  return destination === null || destination === 'document';
}

/**
 * A browser's speculative load (`Sec-Purpose: prefetch`, also `prefetch;prerender`, or the older
 * `Purpose: prefetch`): it says `Sec-Fetch-Dest: document`, but the browser may drop its answer, so it is
 * no document visit.
 */
export function isSpeculative(request: NextRequest): boolean {
  const purpose = request.headers.get('sec-purpose') ?? request.headers.get('purpose') ?? '';
  return purpose.split(';').some((part) => part.trim().toLowerCase() === 'prefetch');
}

/** A Server Action: a POST carrying Next.js's `Next-Action` header. */
export function isServerAction(request: NextRequest): boolean {
  return request.method === 'POST' && request.headers.has('next-action');
}

/**
 * Only a document visit or a Server Action renews: the answer of any other request (a router RSC fetch,
 * a prefetch, another `fetch`) may be dropped, and a renewed cookie with it, leaving the browser with a
 * token that turns stale once the overlap ends.
 */
export function renewsFor(request: NextRequest): boolean {
  return (isDocumentVisit(request) || isServerAction(request)) && renewsOn(request.nextUrl.pathname);
}

async function renewIfDue(request: NextRequest, traceparent: string, traceId: string): Promise<Renewal> {
  const session = sessionFrom(request.cookies.get(SESSION_COOKIE)?.value);
  if (session === null || !due(session) || !renewsFor(request)) {
    return { kind: 'unchanged' };
  }
  const result = await renewSession(session.token, { ...callOptions(request.headers), traceparent });
  if (result.ok) {
    logEvent('INFO', 'proxy', 'session.renewed', traceId);
    return { kind: 'renewed', cookie: sessionCookieFor(result.data) };
  }
  // session.already_renewed: another request renewed first and its answer carries the new cookie;
  // unavailable or anything else: the token stays, and the page itself meets whatever the backend says.
  return problemFields(result.problem).code === 'session.required' ? { kind: 'ended' } : { kind: 'unchanged' };
}

/** Sets HSTS when the request came over HTTPS; never over plain HTTP (the deploy probe, the monitor, Dalton's tunnel). */
function setStrictTransport(headers: Headers, request: NextRequest): void {
  if (forwardedProto(request) === 'https') {
    headers.set('Strict-Transport-Security', STRICT_TRANSPORT_SECURITY);
  }
}

function withCommonHeaders<T extends NextResponse>(response: T, policy: string, request: NextRequest): T {
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  setStrictTransport(response.headers, request);
  return response;
}

/**
 * The F13 headers of the proxy (COOP, CORP, and HSTS over HTTPS) on the answer of a route the proxy does not run on
 * (the upload relay, a turn's event stream) or that answers alone (the check relays). The body passes as it is, a
 * stream included; a new answer, since a relayed one may have headers that cannot change.
 */
export function withOriginHeaders(response: Response, request: NextRequest): Response {
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', SECURITY_HEADERS['Cross-Origin-Opener-Policy']!);
  headers.set('Cross-Origin-Resource-Policy', SECURITY_HEADERS['Cross-Origin-Resource-Policy']!);
  setStrictTransport(headers, request);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const incoming = request.headers.get('traceparent');
  const trace = traceFrom(incoming);
  const nonce = newNonce();
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === 'development');

  if (!isAllowedHost(request)) {
    return withCommonHeaders(misdirected(request, 'proxy', trace.traceId), policy, request);
  }

  if (STATE_CHANGING_METHODS.has(request.method) && !isSameOrigin(request)) {
    logEvent('WARN', 'proxy', 'request.refused', trace.traceId, { method: request.method, reason: 'request.cross_origin' });
    return withCommonHeaders(
      NextResponse.json(
        {
          type: 'urn:gmshield:problem:request.cross_origin',
          title: 'Cross-origin request refused',
          status: 403,
          category: 'request',
          code: 'request.cross_origin',
          params: {},
          traceId: trace.traceId,
        },
        { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
      ),
      policy,
      request,
    );
  }

  const traceparent = parseTraceparent(incoming) === null ? outgoingTraceparent(trace) : incoming!;
  const renewal = await renewIfDue(request, traceparent, trace.traceId);
  // The landing page needs no session: an ended one shows it as signed out, without a notice (Story 10.1).
  if (renewal.kind === 'ended' && request.nextUrl.pathname !== '/' && isDocumentVisit(request)) {
    const back = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    // Next.js needs an absolute Location on a proxy answer: the same origin as the request, then the path.
    return withCommonHeaders(NextResponse.redirect(new URL(endedPath(back), request.nextUrl), 303), policy, request);
  }
  if (renewal.kind === 'renewed') {
    // The page, route or action of this request reads the new token from its own cookie header.
    request.cookies.set(SESSION_COOKIE, renewal.cookie.value);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('content-security-policy', policy);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('traceparent', traceparent);
  requestHeaders.set(PATH_HEADER, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (renewal.kind === 'renewed') {
    response.cookies.set(SESSION_COOKIE, renewal.cookie.value, renewal.cookie.options);
  }
  return withCommonHeaders(response, policy, request);
}

export const config = {
  // Everything but Next.js's static files, the upload relay, whose bodies must stream, and a turn's event stream (Story
  // 2.4), which lives as long as its answer (see above).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|apple-icon.png|api/v1/uploads|api/v1/turns/[^/]+/events).*)'],
};
