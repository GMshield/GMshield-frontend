import { problemFields, type MessagePath } from '@/messages';
import { rateWaitOf } from '@/request-rate';

/** The sign-in screen's address (Story 10.1; it was `/` before). */
export const SIGN_IN_PATH = '/sign-in';

/**
 * The sign-in outcomes that travel in the query string of `/sign-in` (`?signIn=<code>`) after a redirect. Only
 * these codes are ever shown; anything else in the query is ignored, so the URL cannot put text on the page.
 */
export const SIGN_IN_NOTICES = [
  'request.sign_in_expired',
  'request.sign_in_refused',
  // Story 8.1: a confirmation link that is malformed, unknown, expired or used already.
  'request.confirmation_invalid',
  // A password sign-in or sign-up where password accounts are not open: the screen says so.
  'request.sign_up_closed',
  // Story 8.2: a blocked account, after Google or a password; shown with the contact address.
  'request.account_blocked',
  // Story 8.2 part B: Google at an address it does not host, where a password account is (nothing linked or made).
  'request.address_in_use',
  'session.required',
  // Story 8.7: "Excluir conta" signed the visitor out to sign in again (informational), and a deleted account (success).
  'session.reauthentication_required',
  'account.deleted',
  // Story 9.4: a sign-in refused for the request rate; `?wait=` says its seconds.
  'limit.request_rate',
  'integrity.failed',
  'server.unavailable',
  'server.unexpected',
] as const;
export type SignInNotice = (typeof SIGN_IN_NOTICES)[number];

export function signInNoticeFrom(value: unknown): SignInNotice | null {
  return SIGN_IN_NOTICES.find((code) => code === value) ?? null;
}

/** The notice for a problem detail's code; anything unknown is `server.unexpected`. */
export function signInNoticeFor(code: string | null): SignInNotice {
  return signInNoticeFrom(code) ?? 'server.unexpected';
}

/**
 * The notices that are not problems (Story 8.7), with their tone and text; every other notice is an error, said by its
 * code's text.
 */
export const SIGN_IN_INFO_NOTICES = {
  'session.reauthentication_required': { status: 'info', message: 'signIn.notices.reauthenticate' },
  'account.deleted': { status: 'success', message: 'signIn.notices.deleted' },
} as const satisfies Partial<Record<SignInNotice, { readonly status: 'info' | 'success'; readonly message: MessagePath }>>;

/** An instant as the backend writes it, in UTC: the only text `?until=` may hold. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?Z$/;

/** When a block ends (Story 9.8), from a problem's params or the address; null for anything but an instant. */
export function blockedUntil(value: unknown): string | null {
  return typeof value === 'string' && INSTANT.test(value) && !Number.isNaN(new Date(value).getTime()) ? value : null;
}

/**
 * The sign-in screen with the notice of a refused call; one refused for the request rate also says its wait, and one for
 * an automatic block until when (Story 9.8).
 */
export function homeWithProblem(problem: unknown): string {
  const wait = rateWaitOf(problem);
  const { code, params } = problemFields(problem);
  const home = homeWithNotice(signInNoticeFor(code));
  const until = code === 'request.account_blocked' ? blockedUntil(params.until) : null;
  if (until !== null) {
    return `${home}&until=${encodeURIComponent(until)}`;
  }
  return wait === null ? home : `${home}&wait=${wait}`;
}

export function homeWithNotice(notice: SignInNotice): string {
  return `${SIGN_IN_PATH}?signIn=${encodeURIComponent(notice)}`;
}
