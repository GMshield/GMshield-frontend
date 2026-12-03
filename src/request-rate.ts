import { problemFields } from './messages';

/**
 * The refusal of the backend's request rates (Story 9.4), shared by the server and the browser: `limit.request_rate`,
 * with how many whole seconds to wait.
 */
export const REQUEST_RATE = 'limit.request_rate';

/** The longest wait the backend asks for; used when a refusal does not say one that makes sense. */
export const LONGEST_RATE_WAIT = 10;

/** A wait in whole seconds between 1 and {@link LONGEST_RATE_WAIT}, from anything that should be one. */
export function rateSeconds(value: unknown): number {
  const seconds = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
    ? Math.min(Math.ceil(seconds), LONGEST_RATE_WAIT)
    : LONGEST_RATE_WAIT;
}

/** How many seconds a refused request must wait; null when the problem is another one. */
export function rateWaitOf(problem: unknown): number | null {
  const { code, params } = problemFields(problem);
  return code === REQUEST_RATE ? rateSeconds(params.retryAfterSeconds) : null;
}

/** A page refused for the rate: how long to wait, and when, so a second refusal in a row is told from the first. */
export type RateRefusal = { readonly seconds: number; readonly at: number };

export function rateRefusal(seconds: number): RateRefusal {
  return { seconds, at: Date.now() };
}

const DIGEST = 'gmshield-rate-';

/**
 * Ends a page that cannot be built because of the rate. Next.js passes an error's own `digest` to the page's `error.tsx`
 * and hides everything else, so the digest says the wait.
 */
export class RequestRateError extends Error {
  readonly digest: string;

  constructor(readonly seconds: number) {
    super('Too many requests');
    this.name = 'RequestRateError';
    this.digest = `${DIGEST}${seconds}`;
  }
}

/** The wait a {@link RequestRateError} says, as `error.tsx` receives it; null for any other error. */
export function rateWaitOfError(error: unknown): number | null {
  const digest = (error as { digest?: unknown } | null | undefined)?.digest;
  return typeof digest === 'string' && digest.startsWith(DIGEST) ? rateSeconds(digest.slice(DIGEST.length)) : null;
}
