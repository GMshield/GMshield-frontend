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

const MEGABYTE = 1024 * 1024;

/**
 * A size beside a limit, in megabytes of 1024 x 1024 bytes as the limits are ("100 MB"). Cut to one decimal and not
 * rounded, so that a use under the limit never reads as the limit itself.
 */
export function limitSize(bytes: number, language: Language): string {
  const tenths = Math.floor((bytes * 10) / MEGABYTE);
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(tenths / 10)} MB`;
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
