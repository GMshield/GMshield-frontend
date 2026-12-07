import type { Language } from './messages';

/**
 * The limits of an ordinary account (Story 9.3) as the screens say them. A plain module with no message file: the
 * problem texts (`errorText`), the meter and the upload dialog share it, on the server and in the browser.
 */

/** The zone limits reset in: every reset time is said in it, wherever the reader is. */
export const LIMIT_ZONE = 'America/Sao_Paulo';

/** From these shares of a limit the meter warns, and says it is reached. */
export const WARNING_SHARE = 0.8;

/** One limit's use: what is used of its value, and when the use goes back to zero (null when it never does). */
export type LimitUse = { readonly value: number; readonly used: number; readonly resetsAt: string | null };

export type LimitLevel = 'normal' | 'warning' | 'reached';

export function levelOf({ value, used }: Pick<LimitUse, 'value' | 'used'>): LimitLevel {
  if (used >= value) {
    return 'reached';
  }
  return used >= value * WARNING_SHARE ? 'warning' : 'normal';
}

/** A limit of 0 is an administrator's stop (Story 9.9): nothing was used up, and no reset brings it back. */
export function isSuspended({ value }: Pick<LimitUse, 'value'>): boolean {
  return value === 0;
}

const MEGABYTE = 1024 * 1024;

/**
 * A size beside a limit, in megabytes of 1024 x 1024 bytes as the limits are ("100 MB"). Cut to one decimal and not
 * rounded, so that a use under the limit never reads as the limit itself.
 */
export function limitSize(bytes: number, language: Language): string {
  const tenths = Math.floor((bytes * 10) / MEGABYTE);
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(tenths / 10)} MB`;
}

const GIGABYTE = 1024 * MEGABYTE;

/** What an account stores (Story 9.5), as the limits say it; a little is never "0 MB". */
export function storedSize(bytes: number, language: Language): string {
  return bytes > 0 && bytes < MEGABYTE / 10 ? `< ${limitSize(Math.ceil(MEGABYTE / 10), language)}` : limitSize(bytes, language);
}

/** A disk's or a memory's size (Story 9.5), in gigabytes of 1024 x 1024 x 1024 bytes ("931,5 GB"). */
export function serverSize(bytes: number, language: Language): string {
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(bytes / GIGABYTE)} GB`;
}

const NANOS_PER_CENT = 10_000_000n;

/**
 * An AI cost (Story 9.5: whole nano-dollars, as text, since they may pass what a number holds) in dollars with two
 * decimals; "< US$ 0,01" for more than zero but under one cent. Null when it is not such a cost.
 */
export function costText(nanos: string, language: Language): string | null {
  if (!/^\d{1,19}$/.test(nanos)) {
    return null;
  }
  const value = BigInt(nanos);
  const dollars = new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' });
  if (value > 0n && value < NANOS_PER_CENT) {
    return `< ${dollars.format(0.01)}`;
  }
  return dollars.format(Number((value + NANOS_PER_CENT / 2n) / NANOS_PER_CENT) / 100);
}

/**
 * How much of a ceiling in cents a cost in nano-dollars is, in whole percent ("84%"), cut so that a cost under the ceiling
 * never reads as 100% (Story 9.10). Null when either is not what it should be.
 */
export function ceilingPercent(nanos: string, cents: number, language: Language): string | null {
  if (!/^\d{1,19}$/.test(nanos) || !Number.isSafeInteger(cents) || cents <= 0) {
    return null;
  }
  return `${new Intl.NumberFormat(language).format((BigInt(nanos) * 100n) / (BigInt(cents) * NANOS_PER_CENT))}%`;
}

export function limitCount(count: number, language: Language): string {
  return new Intl.NumberFormat(language).format(count);
}

/** When a use resets, in {@link LIMIT_ZONE} ("1 de jan., 00:00"); null when it is not a moment. */
export function resetText(resetsAt: unknown, language: Language): string | null {
  const date = typeof resetsAt === 'string' ? new Date(resetsAt) : null;
  if (date === null || Number.isNaN(date.getTime())) {
    return null;
  }
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: LIMIT_ZONE,
  }).format(date);
}

/** The limits measured in bytes; the others count things. */
const SIZES: ReadonlySet<unknown> = new Set(['file_size', 'storage']);

/** A `limit` problem's params as its text says them: sizes and counts in words, and `reset` when it resets. */
export function limitParams(params: Readonly<Record<string, string | number>>, language: Language): Readonly<Record<string, string | number>> {
  const said: Record<string, string | number> = { ...params };
  for (const name of ['value', 'used']) {
    const amount = params[name];
    if (typeof amount === 'number') {
      said[name] = SIZES.has(params.limit) ? limitSize(amount, language) : limitCount(amount, language);
    }
  }
  const reset = resetText(params.resetsAt, language);
  return reset === null ? said : { ...said, reset };
}
