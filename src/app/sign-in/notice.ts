import { problemFields, type MessagePath } from '@/messages';
import { rateWaitOf } from '@/request-rate';

/**
 * The sign-in outcomes that travel in the query string of `/` (`?signIn=<code>`) after a redirect. Only
 * these codes are ever shown; anything else in the query is ignored, so the URL cannot put text on the page.
 */
export const SIGN_IN_NOTICES = [
  'request.sign_in_expired',
  'request.sign_in_refused',
  // Story 8.1: a confirmation link that is malformed, unknown, expired or used already.
  'request.confirmation_invalid',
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

/** The sign-in screen with the notice of a refused call; one refused for the request rate also says its wait. */
export function homeWithProblem(problem: unknown): string {
  const wait = rateWaitOf(problem);
  const home = homeWithNotice(signInNoticeFor(problemFields(problem).code));
  return wait === null ? home : `${home}&wait=${wait}`;
}

export function homeWithNotice(notice: SignInNotice): string {
  return `/?signIn=${encodeURIComponent(notice)}`;
}
