import { problemFields } from '@/messages';

/**
 * What the browser does when the backend answers `session.renewal_required`: the account's seal version rose while the
 * session was open (an administrator allowed, blocked or moved the account; the GM changed the password or the email on
 * another device), and every call is refused until the session's token is renewed. A page goes through
 * `GET /session/renew`; a call made by the browser (an upload's requests, a question, a roll) cannot be redirected, so
 * it renews here with `POST /session/renew` and is sent once more.
 */
export const RENEWAL_REQUIRED = 'session.renewal_required';
export const RENEWAL_PATH = '/session/renew';
const UNAUTHORIZED = 401;

let renewing: Promise<boolean> | null = null;

/**
 * Renews the session's token; true once the new cookie is set. Calls made while one renewal is on its way share it, so
 * several files refused at the same moment renew once.
 */
export function renewSession(): Promise<boolean> {
  renewing ??= fetch(RENEWAL_PATH, { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
    .then((response) => response.status === 204, () => false)
    .finally(() => {
      renewing = null;
    });
  return renewing;
}

/** Whether an answer is the refusal a renewal lifts. A 401 with no body to read (a HEAD) is taken as one. */
export function asksForRenewal(status: number, problem: unknown, bodiless = false): boolean {
  if (status !== UNAUTHORIZED) {
    return false;
  }
  return bodiless || problemFields(problem).code === RENEWAL_REQUIRED;
}

/**
 * `fetch`, for this site's own `/api/v1` relays: a call refused with `session.renewal_required` renews the session and
 * is sent again, once. Any other answer, a renewal that fails, and a second refusal are returned as they are. The body
 * must be one that can be sent twice (a string, a Blob), which every caller's is. Only a relative `/api/v1/` address
 * is accepted: the browser's modules call nothing else.
 */
export async function fetchRenewing(input: string, init?: RequestInit): Promise<Response> {
  if (!input.startsWith('/api/v1/')) {
    throw new TypeError('fetchRenewing calls this site\'s own relays only');
  }
  const response = await fetch(input, init);
  if (response.status !== UNAUTHORIZED) {
    return response;
  }
  let problem: unknown = null;
  try {
    problem = await response.clone().json();
  } catch {
    return response;
  }
  if (!asksForRenewal(response.status, problem) || init?.signal?.aborted === true || !(await renewSession())) {
    return response;
  }
  return fetch(input, init);
}
