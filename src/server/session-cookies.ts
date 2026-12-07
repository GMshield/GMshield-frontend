import 'server-only';

import { cookies, headers } from 'next/headers';

/**
 * The sign-in cookies, all `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`:
 *
 * - `__Host-gmshield-sign-in`: the backend's sign-in attempt token, for the attempt's 10 minutes. It
 *   rides along with Google's top-level redirect to `/auth/google/callback` (Lax allows that GET).
 * - `__Host-gmshield-session`: `<session token>.<renew-after, in epoch seconds>` (Story 1.10), for what
 *   is left of the session's absolute lifetime. Once the renew-after time passes, `src/proxy.ts` renews
 *   the token before the request goes on. A value without the suffix (Story 1.9) is due at once.
 * - `__Host-gmshield-return`: where to go after signing in again when a session ended (a path of this
 *   site, checked by {@link safeReturnPath}), for an hour.
 * - `__Host-gmshield-pending`: the backend's `pending` of an accepted password sign-up (Story 8.1 part B), for its
 *   hour: while it is there, `/sign-up/sent` offers "Enviar de novo". Cleared when the backend no longer knows it and
 *   when a confirmation succeeds.
 *
 * The frontend keeps no session state: it only carries the tokens to the backend, the attempt in the
 * JSON body and the session in `X-Session-Token`. A value that cannot be a token is treated as absent.
 */
export const SIGN_IN_COOKIE = '__Host-gmshield-sign-in';
export const SESSION_COOKIE = '__Host-gmshield-session';
export const RETURN_COOKIE = '__Host-gmshield-return';
export const PENDING_COOKIE = '__Host-gmshield-pending';

const BASE = { secure: true, httpOnly: true, sameSite: 'lax', path: '/' } as const;
export const SIGN_IN_MAX_AGE = 600;
/**
 * The longest a session cookie lives: the browsers' own cap on a cookie (RFC 6265bis, 400 days). Within it
 * the backend's grant decides, so the session's lifetime stays the backend's setting alone
 * (`GMSHIELD_SESSION_ABSOLUTE_TIMEOUT`), with no copy here to keep in step.
 */
export const SESSION_MAX_AGE = 400 * 24 * 60 * 60;
/** A grant without a usable lifetime: the backend's default absolute timeout. The backend still ends the session. */
export const SESSION_FALLBACK_AGE = 7 * 24 * 60 * 60;
export const RETURN_MAX_AGE = 60 * 60;
/** The backend keeps a pending sign-up for an hour; the cookie does not outlive it. */
export const PENDING_MAX_AGE = 60 * 60;
export const SIGN_IN_COOKIE_OPTIONS = { ...BASE, maxAge: SIGN_IN_MAX_AGE } as const;
export const RETURN_COOKIE_OPTIONS = { ...BASE, maxAge: RETURN_MAX_AGE } as const;
export const PENDING_COOKIE_OPTIONS = { ...BASE, maxAge: PENDING_MAX_AGE } as const;
/** Clears a cookie: the same attributes, expired. */
export const EXPIRED_COOKIE_OPTIONS = { ...BASE, maxAge: 0 } as const;

const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
/** A pending sign-up: 32 random bytes in unpadded Base64url, as the backend makes it. */
const PENDING = /^[A-Za-z0-9_-]{43}$/;

/** A value that can be a pending sign-up, else null: anything else is never kept or sent. */
export function pendingFrom(value: unknown): string | null {
  return typeof value === 'string' && PENDING.test(value) ? value : null;
}
const RENEW_AFTER = /^\d{1,12}$/;

/** A cookie value that can be a token, else null. */
export function tokenFrom(value: string | undefined | null): string | null {
  return typeof value === 'string' && TOKEN.test(value) ? value : null;
}

/** A lifetime from the backend, within (0, limit], else the fallback (by default the limit itself). */
export function maxAgeFrom(seconds: unknown, fallback: number, limit: number = fallback): number {
  return typeof seconds === 'number' && Number.isInteger(seconds) && seconds > 0 && seconds <= limit ? seconds : fallback;
}

/** The session cookie read: the token, and when it is due for renewal (null: due at once). */
export type SessionCookie = { readonly token: string; readonly renewAfter: number | null };

/** `<token>.<renew-after>` or a bare token of Story 1.9; anything else is no session. */
export function sessionFrom(value: string | undefined | null): SessionCookie | null {
  if (typeof value !== 'string') {
    return null;
  }
  const dot = value.lastIndexOf('.');
  if (dot === -1) {
    const token = tokenFrom(value);
    return token === null ? null : { token, renewAfter: null };
  }
  const token = tokenFrom(value.slice(0, dot));
  const suffix = value.slice(dot + 1);
  return token === null || !RENEW_AFTER.test(suffix) ? null : { token, renewAfter: Number(suffix) };
}

/** Whether the token should be renewed before this request: past its renew-after time, or without one. */
export function due(session: SessionCookie, nowSeconds: number = Math.floor(Date.now() / 1000)): boolean {
  return session.renewAfter === null || nowSeconds >= session.renewAfter;
}

export type CookieOptions = typeof BASE & { readonly maxAge: number };

/**
 * The session cookie for a backend grant: `<token>.<now + renewAfterSeconds>`, living `expiresInSeconds`
 * (at most {@link SESSION_MAX_AGE}; {@link SESSION_FALLBACK_AGE} when it is missing or out of range). A renew-after beyond the cookie's life is clamped to it, so the last
 * window renews only when the session ends; a missing or odd renew-after makes the token due at once.
 */
export function sessionCookieFor(
  grant: { readonly sessionToken: string; readonly expiresInSeconds?: unknown; readonly renewAfterSeconds?: unknown },
  nowSeconds: number = Math.floor(Date.now() / 1000),
): { readonly value: string; readonly options: CookieOptions } {
  const maxAge = maxAgeFrom(grant.expiresInSeconds, SESSION_FALLBACK_AGE, SESSION_MAX_AGE);
  const renewIn = grant.renewAfterSeconds;
  const renewAfter = typeof renewIn === 'number' && Number.isInteger(renewIn) && renewIn >= 0 ? Math.min(renewIn, maxAge) : 0;
  return { value: `${grant.sessionToken}.${nowSeconds + renewAfter}`, options: { ...BASE, maxAge } };
}

/** A base that is never fetched: it only lets `URL` resolve a path, whose origin must then stay this one. */
const RETURN_BASE = 'https://return.invalid';

/**
 * Where to return after signing in: a path of this site with its query, else `/`. Refused: anything that
 * is not a single-slash path (`//host`, `/\host`, a scheme), control characters, and the sign-in, Google,
 * API and renewal routes, which would loop or leave the page.
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') || value.startsWith('//')) {
    return '/';
  }
  if (value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) {
    return '/';
  }
  let url: URL;
  try {
    url = new URL(value, RETURN_BASE);
  } catch {
    return '/';
  }
  if (url.origin !== RETURN_BASE) {
    return '/';
  }
  // Compared decoded, as Next.js routes it: `/%73ign-in/ended` is `/sign-in/ended`.
  let path: string;
  try {
    path = decodeURIComponent(url.pathname).toLowerCase();
  } catch {
    return '/';
  }
  for (const blocked of ['/sign-in', '/sign-up', '/confirm', '/forgot-password', '/reset-password', '/confirm-email', '/auth', '/api', '/session/renew']) {
    if (path === blocked || path.startsWith(`${blocked}/`)) {
      return '/';
    }
  }
  return `${url.pathname}${url.search}`;
}

/** Where a signed-in visitor goes when nothing says where else: the shell's first entry (Story 1.11). */
export const SIGNED_IN_HOME = '/questions';

/**
 * Where a finished sign-in lands (Story 10.1): the page an ended session left, else {@link SIGNED_IN_HOME}. `/`, with
 * or without a query, is the landing page, so it never counts as a place to come back to.
 */
export function signedInPath(value: unknown): string {
  const back = safeReturnPath(value);
  return back.split('?')[0] === '/' ? SIGNED_IN_HOME : back;
}

/** `/sign-in/ended`, which clears the session cookie and says "Sua sessão terminou.", returning to `next` later. */
export function endedPath(next: string): string {
  return `/sign-in/ended?next=${encodeURIComponent(safeReturnPath(next))}`;
}

/**
 * `/sign-in/return`, for a visitor with no session cookie at all (Story 8.4): it keeps `next` in the return cookie and
 * goes to the sign-in screen without a notice, so signing in lands back on `next`.
 */
export function signedOutPath(next: string): string {
  return `/sign-in/return?next=${encodeURIComponent(safeReturnPath(next))}`;
}

/** The page that asks an account on an older version to accept the terms again (Story 10.2), going on to `next` after. */
export const ACCEPT_TERMS_PATH = '/accept-terms';

export function acceptTermsPath(next: string): string {
  return `${ACCEPT_TERMS_PATH}?next=${encodeURIComponent(safeReturnPath(next))}`;
}

/** `/session/renew`, which renews the token and goes back to `next`. */
export function renewPath(next: string): string {
  return `/session/renew?next=${encodeURIComponent(safeReturnPath(next))}`;
}

/**
 * The path (and query) of the page being rendered, set on the request by the proxy (`src/proxy.ts`), which
 * replaces any value a browser sent. A layout has no other way to know it, and needs it to come back to the
 * same place after an ended or renewed session.
 */
export const PATH_HEADER = 'x-gmshield-path';

/** The page being rendered, as a safe return path (`/` when unknown). */
export async function currentPath(): Promise<string> {
  return safeReturnPath((await headers()).get(PATH_HEADER));
}

export async function currentSessionToken(): Promise<string | null> {
  return sessionFrom((await cookies()).get(SESSION_COOKIE)?.value)?.token ?? null;
}

export async function currentSignInToken(): Promise<string | null> {
  return tokenFrom((await cookies()).get(SIGN_IN_COOKIE)?.value);
}

/** The pending sign-up this browser keeps (Story 8.1 part B), or null. */
export async function currentPendingSignUp(): Promise<string | null> {
  return pendingFrom((await cookies()).get(PENDING_COOKIE)?.value);
}
