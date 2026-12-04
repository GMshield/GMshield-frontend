import 'server-only';

import { headers } from 'next/headers';
import { cache } from 'react';

import { RequestRateError, rateWaitOf } from '../request-rate';

import { clientAddressFrom, createBackendClient } from './backend/client';
import type { components } from './backend/generated/public';
import { errorType } from './health';
import { logEvent } from './log';
import { pageReadOf, waitedFor } from './request-rate';
import { currentSettings } from './settings';
import { outgoingTraceparent, traceFrom } from './trace';

/**
 * Sign-in, the signed-in account, renewal and sign-out, through the backend (Stories 1.9 and 1.10), password
 * sign-up with its confirmation link (Story 8.1), password sign-in (Story 8.2), password recovery (Story 8.3), the account page with its email change (Story 8.4), and the account's deletion (Story 8.7). The backend alone talks to Google and sends mail; these calls only
 * relay tokens and the visitor's choices. Nothing here logs a token, a code, a password, an email address or a username.
 */
const UNIT = 'server.accounts';

type Schemas = components['schemas'];
export type SignInStarted = Schemas['SignInStarted'];
export type SignInOutcome = Schemas['SignInOutcome'];
export type SessionGrant = Schemas['SessionGrant'];
export type Me = Schemas['Me'];
export type SignUpRequest = Schemas['SignUpRequest'];
export type SignUpAccepted = Schemas['SignUpAccepted'];
export type PasswordSignInRequest = Schemas['PasswordSignInRequest'];
export type PasswordSignInOutcome = Schemas['PasswordSignInOutcome'];
export type AccountDetails = Schemas['AccountDetails'];
export type AccountPreferences = Schemas['AccountPreferences'];
export type AccountDeletionCounts = Schemas['AccountDeletionCounts'];
export type AccountUsage = Schemas['AccountUsage'];

/** A backend answer: its data, or the problem detail it sent (or a stand-in problem when it did not answer). */
export type Result<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly status: number; readonly problem: unknown };

export type CallOptions = {
  /** For tests only. */
  readonly baseUrl?: string;
  /**
   * The incoming `traceparent`, for callers outside a page, route or action (the proxy), where
   * `next/headers` is not there to give it.
   */
  readonly traceparent?: string | null;
  /** The visitor's address, for the same callers (Story 9.4); see {@link callOptions}. */
  readonly clientAddress?: string | null;
};

/** The options of a call made for an incoming request, by the proxy or a route: its trace and the visitor's address. */
export function callOptions(incoming: Headers): CallOptions {
  return {
    traceparent: incoming.get('traceparent'),
    clientAddress: clientAddressFrom(incoming, currentSettings().clientAddressHeader),
  };
}

/**
 * The callback's own limit: the backend may spend up to 15 s on Google's token endpoint (5 s to connect,
 * 10 s to read) after it has already used up the attempt, so the default 2 s would show "unavailable"
 * for a sign-in that is still going through.
 */
export const GOOGLE_CALLBACK_TIMEOUT_MS = 16_000;

/** The problem used when the backend does not answer: the frontend shows its "unavailable" text. */
export const UNAVAILABLE = { status: 503, category: 'server', code: 'server.unavailable', params: {} } as const;

async function backend(options: CallOptions, timeoutMs?: number) {
  // Outside a page, route or action (the proxy) `next/headers` is not there: it passes both in.
  const incoming = options.traceparent === undefined ? await headers() : null;
  const trace = traceFrom(incoming === null ? options.traceparent : incoming.get('traceparent'));
  const settings = currentSettings();
  return {
    trace,
    incoming,
    client: createBackendClient({
      baseUrl: options.baseUrl ?? settings.backendUrl,
      traceparent: outgoingTraceparent(trace),
      timeoutMs,
      // The visitor's address for the backend's guard (Story 8.5) and rates (Story 9.4), from the header the setting
      // names, if any.
      clientAddress: incoming === null ? (options.clientAddress ?? null) : clientAddressFrom(incoming, settings.clientAddressHeader),
    }),
  };
}

/**
 * One backend call: its data, or the problem it answered, with a log line that names the event and status only. A call
 * refused for the request rate did nothing, so a page's call may be sent again; see `./request-rate` (Story 9.4).
 *
 * @throws RequestRateError when a signed-in page cannot be built because of the rate.
 */
export async function call<T>(
  event: string,
  options: CallOptions,
  send: (client: Awaited<ReturnType<typeof backend>>['client']) => Promise<{ data?: T; error?: unknown; response: Response }>,
  timeoutMs?: number,
): Promise<Result<T>> {
  const { trace, client, incoming } = await backend(options, timeoutMs);
  const result = await sent(event, trace.traceId, () => send(client));
  const wait = result.ok ? null : rateWaitOf(result.problem);
  const page = wait === null ? null : pageReadOf(incoming);
  if (wait === null || page === null) {
    return result;
  }
  if (page === 'router' && (await waitedFor(wait))) {
    return call(event, options, send, timeoutMs);
  }
  throw new RequestRateError(wait);
}

/** Sends a call once. */
async function sent<T>(
  event: string,
  traceId: string,
  send: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<Result<T>> {
  try {
    const { data, error, response } = await send();
    if (response.ok) {
      return { ok: true, data: data as T };
    }
    logEvent('INFO', UNIT, `${event}.refused`, traceId, { backendStatus: response.status });
    return { ok: false, status: response.status, problem: error };
  } catch (failure) {
    logEvent('WARN', UNIT, `${event}.backend_unreachable`, traceId, { errorType: errorType(failure) });
    return { ok: false, status: UNAVAILABLE.status, problem: UNAVAILABLE };
  }
}

export function startGoogleSignIn(options: CallOptions = {}): Promise<Result<SignInStarted>> {
  return call('sign_in.start', options, (client) => client.POST('/api/v1/sign-in/google'));
}

export function finishGoogleSignIn(body: Schemas['GoogleCallback'], options: CallOptions = {}): Promise<Result<SignInOutcome>> {
  return call(
    'sign_in.callback',
    options,
    (client) => client.POST('/api/v1/sign-in/google/callback', { body }),
    GOOGLE_CALLBACK_TIMEOUT_MS,
  );
}

export function completeSignIn(body: Schemas['CompleteSignIn'], options: CallOptions = {}): Promise<Result<SessionGrant>> {
  return call('sign_in.complete', options, (client) => client.POST('/api/v1/sign-in/complete', { body }));
}

/**
 * Whether password sign-up is open (Story 8.1): false when the backend says so, does not answer, or cannot be reached
 * at all. It only decides whether the way to `/sign-up` is shown, so it never fails the page that asks.
 */
export async function signUpOpen(options: CallOptions = {}): Promise<boolean> {
  try {
    const result = await call('sign_up.availability', options, (client) => client.GET('/api/v1/sign-up'));
    return result.ok && result.data.open === true;
  } catch {
    return false;
  }
}

/**
 * A password sign-up: the same 202 whatever the address, with the `pending` that "Enviar de novo" sends back (Story 8.1
 * part B), or a refusal under one of the form's fields.
 */
export function signUp(body: SignUpRequest, options: CallOptions = {}): Promise<Result<SignUpAccepted>> {
  return call('sign_up.submit', options, (client) => client.POST('/api/v1/sign-up', { body }));
}

/**
 * Sends a pending sign-up's mail again (Story 8.1 part B): the same 202 whatever the account. An unknown or expired
 * pending is `request.pending_invalid`.
 */
export function resendSignUp(pending: string, language: SignUpRequest['language'], options: CallOptions = {}): Promise<Result<undefined>> {
  return call('sign_up.resend', options, (client) => client.POST('/api/v1/sign-up/resend', { body: { pending, language } }));
}

/**
 * Confirms an address with its link and the password chosen at sign-up: the account becomes active and its first
 * session is granted. A wrong password is `request.password_wrong`, and the link stays usable.
 */
export function confirmSignUp(token: string, password: string, options: CallOptions = {}): Promise<Result<SessionGrant>> {
  return call('sign_up.confirm', options, (client) => client.POST('/api/v1/sign-up/confirm', { body: { token, password } }));
}

/**
 * Asks for a password-recovery link (Story 8.3): the same 202 whatever the address. Only an address the backend would
 * refuse at sign-up is `request.email_invalid`.
 */
export function requestRecovery(email: string, language: SignUpRequest['language'], options: CallOptions = {}): Promise<Result<undefined>> {
  return call('recovery.request', options, (client) => client.POST('/api/v1/password-recovery', { body: { email, language } }));
}

/**
 * Checks a recovery link without using it (Story 8.3): ok while it can be used, else `request.recovery_invalid`.
 */
export function checkRecovery(token: string, options: CallOptions = {}): Promise<Result<undefined>> {
  return call('recovery.check', options, (client) => client.POST('/api/v1/password-recovery/check', { body: { token } }));
}

/**
 * Sets a new password with a recovery link (Story 8.3): every session of the account ends and a new one is granted. A
 * password the rules refuse leaves the link usable; a link that cannot be used is `request.recovery_invalid`.
 */
export function resetPassword(token: string, password: string, options: CallOptions = {}): Promise<Result<SessionGrant>> {
  return call('recovery.reset', options, (client) =>
    client.POST('/api/v1/password-recovery/reset', { body: { token, password } }),
  );
}

/**
 * Signs in with a username or an address and a password (Story 8.2): a session for an active account, or the pending
 * of an unconfirmed one for "Enviar de novo". A wrong login or password is `request.credentials_wrong`, whatever was
 * wrong; a blocked account (with the right password) is `request.account_blocked`.
 */
export function passwordSignIn(body: PasswordSignInRequest, options: CallOptions = {}): Promise<Result<PasswordSignInOutcome>> {
  return call('sign_in.password', options, (client) => client.POST('/api/v1/sign-in/password', { body }));
}

export function currentAccount(sessionToken: string, options: CallOptions = {}): Promise<Result<Me>> {
  return call('session.me', options, (client) =>
    client.GET('/api/v1/me', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/**
 * The signed-in account, read once per server request (Story 6.4 part B): the signed-in layout and the Shield's page
 * share this read, so the page's account id (which keys the pending rolls) is the layout's and `/me` is asked once.
 */
export const requestAccount = cache((sessionToken: string): Promise<Result<Me>> => currentAccount(sessionToken));

/**
 * Renews the session (Story 1.10): a new token, the presented one still served for the overlap. A refusal
 * is `session.already_renewed` (another renewal came first; keep using the token), or `session.required`.
 */
export function renewSession(sessionToken: string, options: CallOptions = {}): Promise<Result<SessionGrant>> {
  return call('session.renew', options, (client) =>
    client.POST('/api/v1/session/renewal', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

export function endSession(sessionToken: string, options: CallOptions = {}): Promise<Result<undefined>> {
  return call('session.end', options, (client) =>
    client.DELETE('/api/v1/session', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/**
 * The signed-in account's page (Story 8.4): username, address, sign-in methods, tier, and the stored language and theme
 * (null until chosen).
 */
export function accountDetails(sessionToken: string, options: CallOptions = {}): Promise<Result<AccountDetails>> {
  return call('account.read', options, (client) =>
    client.GET('/api/v1/account', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/**
 * What deleting the signed-in account takes (Story 8.7): how many systems, campaigns (archived ones included),
 * materials, artifacts, conversations and stored dice rolls it owns, for its confirmation dialog only.
 */
export function accountDeletionCounts(sessionToken: string, options: CallOptions = {}): Promise<Result<AccountDeletionCounts>> {
  return call('account.deletion_counts', options, (client) =>
    client.GET('/api/v1/account/deletion', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/**
 * Deletes the signed-in account and everything it holds (Story 8.7), with no undo: 204, after which every session of it
 * has ended. A sign-in older than the backend's window (10 minutes) is `session.reauthentication_required` (403) and
 * changes nothing.
 */
export function deleteAccount(sessionToken: string, options: CallOptions = {}): Promise<Result<undefined>> {
  return call('account.delete', options, (client) =>
    client.DELETE('/api/v1/account', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/**
 * Stores the language and/or theme the account chose (Story 8.4), so the next sign-in elsewhere gets them. A value not
 * offered, or neither, is `request.preference_invalid`.
 */
export function storePreferences(sessionToken: string, body: AccountPreferences, options: CallOptions = {}): Promise<Result<undefined>> {
  return call('account.preferences', options, (client) =>
    client.PATCH('/api/v1/account/preferences', { params: { header: { 'X-Session-Token': sessionToken } }, body }),
  );
}

/**
 * Accepts the terms of use and the privacy notice at the version that was shown (Story 10.2). Unticked is
 * `request.terms_required`; a version that is no longer the current one is `request.terms_outdated`.
 */
export function acceptTerms(sessionToken: string, body: Schemas['AcceptTerms'], options: CallOptions = {}): Promise<Result<undefined>> {
  return call('account.terms', options, (client) =>
    client.POST('/api/v1/account/terms', { params: { header: { 'X-Session-Token': sessionToken } }, body }),
  );
}

/**
 * Changes the password while signed in (Story 8.4): every session of the account ends and a new one is granted. A Google
 * only account is `request.password_not_set`; a new password the rules refuse, or a wrong current one
 * (`request.current_password_wrong`), changes nothing.
 */
export function changePassword(
  sessionToken: string,
  body: Schemas['PasswordChange'],
  options: CallOptions = {},
): Promise<Result<SessionGrant>> {
  return call('account.password', options, (client) =>
    client.POST('/api/v1/account/password', { params: { header: { 'X-Session-Token': sessionToken } }, body }),
  );
}

/**
 * Asks to move the signed-in account to a new address (Story 8.4 part B): 202 with no body whatever the address. An
 * account linked to Google is `request.email_managed_by_google`; then `request.email_invalid`, `request.email_unchanged`
 * and `request.current_password_wrong`, each changing nothing.
 */
export function requestEmailChange(
  sessionToken: string,
  body: Schemas['EmailChangeRequest'],
  options: CallOptions = {},
): Promise<Result<undefined>> {
  return call('account.email', options, (client) =>
    client.POST('/api/v1/account/email', { params: { header: { 'X-Session-Token': sessionToken } }, body }),
  );
}

/** Checks an email-change link without using it (Story 8.4 part B): ok while it can be used, else `request.email_change_invalid`. */
export function checkEmailChange(token: string, options: CallOptions = {}): Promise<Result<undefined>> {
  return call('account.email_check', options, (client) => client.POST('/api/v1/account/email/check', { body: { token } }));
}

/**
 * Confirms an email-change link (Story 8.4 part B), no session needed: the account moves to the new address and its
 * sessions renew. A link that cannot be used, or an address another account took meanwhile, is
 * `request.email_change_invalid`.
 */
export function confirmEmailChange(
  token: string,
  language: Schemas['EmailChangeConfirm']['language'],
  options: CallOptions = {},
): Promise<Result<undefined>> {
  return call('account.email_confirm', options, (client) =>
    client.POST('/api/v1/account/email/confirm', { body: { token, language } }),
  );
}

/** Where the browser may be sent after starting: Google's authorization endpoint, or the frontend's own callback path. */
export function safeAuthorizationUrl(url: unknown): string | null {
  if (typeof url !== 'string') {
    return null;
  }
  // The frontend's own callback (the backend's test-mode stand-in): a same-origin path, harmless in any mode.
  if (url.startsWith('/auth/google/callback?')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.host === 'accounts.google.com' && parsed.username === '' ? url : null;
  } catch {
    return null;
  }
}

/** The account's use of its limits (Story 9.3): each with its value, and when pages and questions reset. */
export function accountUsage(sessionToken: string, options: CallOptions = {}): Promise<Result<AccountUsage>> {
  return call('account.usage', options, (client) =>
    client.GET('/api/v1/account/usage', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}
