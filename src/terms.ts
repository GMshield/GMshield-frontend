import type { Language } from './messages';

/**
 * The version of the published terms of use and privacy notice (Story 10.2): one date for both, because one tick accepts
 * both. A change of either text is a new date, here and in the backend (`SignIn.TERMS_VERSION`), whose contract a test
 * compares with this.
 */
export const TERMS_VERSION = '2026-12-03';

/** A version as the texts say it: "3 de dezembro de 2026", "3 December 2026"; the text itself when it is not a date. */
export function termsDate(language: Language, version: string = TERMS_VERSION): string {
  const date = new Date(version);
  if (Number.isNaN(date.getTime())) {
    return version;
  }
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Longer than any version, so a cut never turns another value into one. */
const VERSION_LIMIT = 40;

/** The version a form showed, as it says in its hidden field; the backend decides whether it is the current one. */
export function termsVersionOf(form: FormData): string {
  const shown = form.get('termsVersion');
  return typeof shown === 'string' ? shown.slice(0, VERSION_LIMIT) : '';
}

/** The terms of a refused form: at `request.terms_outdated` unticked and at the current version, else as sent. */
export function termsAfter(
  code: string | null,
  termsAccepted: boolean,
  termsVersion: string,
): { readonly termsAccepted: boolean; readonly termsVersion: string } {
  return code === 'request.terms_outdated' ? { termsAccepted: false, termsVersion: TERMS_VERSION } : { termsAccepted, termsVersion };
}
