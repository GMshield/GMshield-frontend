/**
 * The password rules as the backend checks them (`PasswordRules`, public contract 1.95.0), for the live checklist of
 * sign-up, password reset and password change. The backend is the authority: these mirror its definitions exactly, on
 * the NFC form, counted in code points.
 * - uppercase: Unicode `Uppercase` (Java `Character.isUpperCase`);
 * - digit: `Nd` (Java `Character.isDigit`);
 * - special: any code point that is neither a letter (`L`) nor an `Nd` digit, spaces included.
 * The breach list stays on the server: a listed password is refused there, never guessed here.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** The checklist's items, in the order it shows them. */
export const PASSWORD_RULES = ['length', 'uppercase', 'digit', 'special'] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];
export type PasswordChecks = Readonly<Record<PasswordRule, boolean>>;

/** The strength levels, weakest first; `null` while nothing is typed. */
export const STRENGTH_LEVELS = ['weak', 'fair', 'good', 'strong'] as const;
export type StrengthLevel = (typeof STRENGTH_LEVELS)[number];

const UPPERCASE = /\p{Uppercase}/u;
const DIGIT = /\p{Nd}/u;
const SPECIAL = /[^\p{L}\p{Nd}]/u;
/** The length bands above the minimum that each add to the score. */
const LONGER = 16;
const LONGEST = 20;
/** Distinct characters from which a password counts as varied (not one character repeated). */
const VARIED = 10;

export function passwordChecks(password: string): PasswordChecks {
  const normalized = password.normalize('NFC');
  const length = [...normalized].length;
  return {
    length: length >= PASSWORD_MIN_LENGTH && length <= PASSWORD_MAX_LENGTH,
    uppercase: UPPERCASE.test(normalized),
    digit: DIGIT.test(normalized),
    special: SPECIAL.test(normalized),
  };
}

export type PasswordStrength = {
  readonly checks: PasswordChecks;
  readonly level: StrengthLevel | null;
};

/**
 * A simple local score (Dalton, 2026-12-11; no scoring library): a password that misses a rule (over 128 characters
 * included, which the backend refuses) is weak; one that meets
 * all four is fair, and gains a step for 16 or more characters, another for 20 or more, and one for character variety
 * (10 or more distinct characters), up to strong.
 */
export function passwordStrength(password: string): PasswordStrength {
  const checks = passwordChecks(password);
  if (password === '') {
    return { checks, level: null };
  }
  if (!PASSWORD_RULES.every((rule) => checks[rule])) {
    return { checks, level: 'weak' };
  }
  const characters = [...password.normalize('NFC')];
  const bonus = Number(characters.length >= LONGER) + Number(characters.length >= LONGEST) + Number(new Set(characters).size >= VARIED);
  return { checks, level: STRENGTH_LEVELS[Math.min(1 + bonus, STRENGTH_LEVELS.length - 1)] ?? 'strong' };
}
