import { limitCount } from './limits';
import type { Language, Translate } from './messages';

/**
 * The settings an administrator changes (Story 9.9), as the screens say and read them: the backend's whole units (bytes,
 * seconds, cents, counts) in the units of a person (MB, minutes, dollars). A plain module with no message file, shared by
 * the form, its action and the audit log.
 */
export const SETTING_GROUPS = {
  limits: ['file_size', 'storage', 'pages', 'questions'],
  blocks: ['limit_count', 'limit_window', 'upload_count', 'upload_window', 'rate_count', 'rate_window'],
  ceiling: ['spending_ceiling'],
} as const;
export type SettingGroup = keyof typeof SETTING_GROUPS;
export type SettingName = (typeof SETTING_GROUPS)[SettingGroup][number];
export const SETTING_NAMES: readonly SettingName[] = Object.values(SETTING_GROUPS).flat();

/** A setting as the backend answers it: whole units, null for no ceiling. */
export type SettingItem = { readonly name: string; readonly value: number | null; readonly defaultValue: number | null; readonly version: number };

export function isSettingName(value: unknown): value is SettingName {
  return (SETTING_NAMES as readonly unknown[]).includes(value);
}

const MEGABYTE = 1024 * 1024;
const MINUTE = 60;
const CENTS = 100;
const THIRTY_DAYS = 30 * 24 * 60;
const MOST_COUNT = 1_000_000;

type Unit = 'size' | 'minutes' | 'money' | 'pages' | 'questions' | 'events' | 'files' | 'rateMinutes';
type Kind = {
  readonly unit: Unit;
  /** How many of the backend's units one of the field's is. */
  readonly scale: number;
  /** The smallest and largest value, in the field's unit; the backend decides, these are only said. */
  readonly least: number;
  readonly most: number;
};
const window: Kind = { unit: 'minutes', scale: MINUTE, least: 1, most: THIRTY_DAYS };
const counted = (unit: Unit, least: number): Kind => ({ unit, scale: 1, least, most: MOST_COUNT });
const KINDS: Readonly<Record<SettingName, Kind>> = {
  file_size: { unit: 'size', scale: MEGABYTE, least: 1, most: 2048 },
  storage: { unit: 'size', scale: MEGABYTE, least: 1, most: MEGABYTE },
  pages: counted('pages', 0),
  questions: counted('questions', 0),
  limit_count: counted('events', 1),
  limit_window: window,
  upload_count: counted('files', 1),
  upload_window: window,
  rate_count: counted('rateMinutes', 1),
  rate_window: window,
  spending_ceiling: { unit: 'money', scale: CENTS, least: 0.01, most: 1_000_000 },
};

export function settingUnit(name: SettingName): Unit {
  return KINDS[name].unit;
}

/** A stored value as its field holds it, in the language's way; empty for no ceiling. */
export function settingField(name: SettingName, value: number | null, language: Language): string {
  if (value === null) {
    return '';
  }
  const { unit, scale } = KINDS[name];
  const cents = unit === 'money' ? 2 : 0;
  return new Intl.NumberFormat(language, { minimumFractionDigits: cents, maximumFractionDigits: unit === 'money' ? 2 : 6 }).format(value / scale);
}

function withUnit(unit: Unit, amount: number, language: Language, t: Translate): string {
  switch (unit) {
    case 'money':
      return new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' }).format(amount);
    case 'size':
      return `${new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(amount)} MB`;
    default:
      return t(`administration.limits.amounts.${unit}.${amount === 1 ? 'one' : 'other'}`, {
        count: Number.isInteger(amount) ? limitCount(amount, language) : new Intl.NumberFormat(language).format(amount),
      });
  }
}

/** A stored value with its unit ("100 MB", "1.440 minutos", "US$ 12,50"); in words for no ceiling. */
export function settingText(name: SettingName, value: number | null, language: Language, t: Translate): string {
  return value === null ? t('administration.limits.noCeiling') : withUnit(KINDS[name].unit, value / KINDS[name].scale, language, t);
}

/** Why a typed value is refused, as the backend names it. */
const REASONS = ['not_whole', 'too_small', 'too_large', 'over_storage', 'under_file_size', 'never_reached'] as const;
export type SettingReason = (typeof REASONS)[number];

export function isSettingReason(value: unknown): value is SettingReason {
  return (REASONS as readonly unknown[]).includes(value);
}

export function reasonText(name: SettingName, reason: SettingReason, language: Language, t: Translate): string {
  const { unit, least, most } = KINDS[name];
  if (reason === 'not_whole' && unit === 'money') {
    return t('administration.limits.reasons.not_money');
  }
  return t(`administration.limits.reasons.${reason}`, {
    least: withUnit(unit, least, language, t),
    most: withUnit(unit, most, language, t),
  });
}

/** More digits than any value has: told as too large before a number would lose its last digits. */
const MOST_DIGITS = 9;

/**
 * What was typed in a field, in the backend's unit, or why it is none. Digits, with the language's thousands in their
 * places (a first group led by 0 is none: "0.500" may mean half) and, for money, its decimal sign and at most two decimals. Empty is no ceiling.
 */
export function parseSetting(name: SettingName, typed: string, language: Language): { readonly value: number | null } | { readonly reason: SettingReason } {
  const text = typed.trim();
  const { unit, scale } = KINDS[name];
  if (text === '' && unit === 'money') {
    return { value: null };
  }
  const [thousands, decimal] = language === 'pt-BR' ? ['\\.', ','] : [',', '\\.'];
  const cents = unit === 'money' ? `(?:${decimal}(\\d{1,2}))?` : '()';
  const match = new RegExp(`^(-?)(\\d+|[1-9]\\d{0,2}(?:${thousands}\\d{3})+)${cents}$`).exec(text);
  if (match === null) {
    return { reason: 'not_whole' };
  }
  const digits = match[2]!.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (digits.length > MOST_DIGITS) {
    return { reason: match[1] === '-' ? 'too_small' : 'too_large' };
  }
  const whole = Number(digits) * scale + Number((match[3] ?? '').padEnd(2, '0'));
  return { value: match[1] === '-' && whole > 0 ? -whole : whole };
}
