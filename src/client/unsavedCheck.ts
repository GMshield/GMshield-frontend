import { fetchRenewing } from '@/client/session-renewal';

/**
 * The browser's side of a check made before a save (Story 7.5 part B's rule check, Story 7.6 part B's balance check),
 * towards this site only: the check is started with a `POST` on a relay and read with a `GET` on another until it is
 * done or failed. The relays reach the backend; the browser never does, and nothing of the check is kept in the browser.
 */

/** The problem used when the relay does not answer or answers something else: the generic "unavailable" text. */
export const UNAVAILABLE = { status: 503, category: 'server', code: 'server.unavailable', params: {} } as const;

export type CheckStarted = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly status: number; readonly problem: unknown };

export type CheckReadOf<C> = { readonly ok: true; readonly check: C } | { readonly ok: false; readonly status: number; readonly problem: unknown };

/** The calls a check makes, replaceable in tests: `T` what is checked, `C` the check as the relay answers it. */
export type CheckCalls<T, C> = {
  readonly start: (campaignId: string, typed: T) => Promise<CheckStarted>;
  readonly read: (checkId: string, signal?: AbortSignal) => Promise<CheckReadOf<C>>;
};

/** Whether a check's common part is as a relay answers it: an id, a state, an optional code and an optional version. */
export function isCheckState(value: unknown): value is { id: string; state: 'pending' | 'done' | 'failed'; code?: string; version?: number | null } {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const check = value as Record<string, unknown>;
  return typeof check.id === 'string' && (check.state === 'pending' || check.state === 'done' || check.state === 'failed')
    && (check.code === undefined || typeof check.code === 'string')
    && (check.version === null || check.version === undefined || Number.isInteger(check.version));
}

/**
 * Starts a check with this body on the relay at `/api/v1/{path}` (this site's only); answers its id, or the problem the
 * relay answered.
 */
export async function startCheck(path: string, body: unknown): Promise<CheckStarted> {
  try {
    const response = await fetchRenewing(`/api/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const answer: unknown = await response.json().catch(() => null);
    if (response.status === 202 && typeof (answer as { id?: unknown } | null)?.id === 'string') {
      return { ok: true, id: (answer as { id: string }).id };
    }
    return { ok: false, status: response.status, problem: answer ?? UNAVAILABLE };
  } catch {
    return { ok: false, status: UNAVAILABLE.status, problem: UNAVAILABLE };
  }
}

/**
 * Reads a check on the relay at `/api/v1/{path}`; the problem the relay answered (404 for one that is not the
 * account's), or "unavailable".
 */
export async function readCheck<C>(path: string, isCheck: (value: unknown) => value is C, signal?: AbortSignal): Promise<CheckReadOf<C>> {
  try {
    const response = await fetchRenewing(`/api/v1/${path}`, { credentials: 'same-origin', cache: 'no-store', signal });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 200 && isCheck(body)) {
      return { ok: true, check: body };
    }
    return { ok: false, status: response.status === 200 ? UNAVAILABLE.status : response.status, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, status: UNAVAILABLE.status, problem: UNAVAILABLE };
  }
}
