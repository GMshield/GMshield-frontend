'use server';

import { cookies } from 'next/headers';

import { translator } from '@/messages';
import { LANGUAGE_COOKIE, PREFERENCE_COOKIE_OPTIONS, THEME_COOKIE, currentPreferences, languageFrom, themeFrom } from '@/preferences';
import { storePreferences } from '@/server/accounts';
import { flash } from '@/server/flash';
import { currentSessionToken } from '@/server/session-cookies';

/**
 * The Server Action behind PreferencesForm, in the account menu, on the Account page and on the signed-out screens. It
 * sets each cookie whose submitted value is on its allowlist and ignores anything else, so the choice applies at once;
 * Next.js then renders the page again with the new cookies. Signed in (Story 8.4), it also stores the choice on the
 * account, so the next sign-in elsewhere gets it; when that fails the cookie stays set and a toast says the choice is
 * kept only in this browser. The proxy (src/proxy.ts) and Next.js both refuse a cross-origin POST before it gets here.
 */
export async function savePreferences(form: FormData): Promise<void> {
  const theme = themeFrom(form.get('theme'));
  const language = languageFrom(form.get('language'));
  if (theme === null && language === null) {
    return;
  }
  const jar = await cookies();
  if (theme !== null) {
    jar.set(THEME_COOKIE, theme, PREFERENCE_COOKIE_OPTIONS);
  }
  if (language !== null) {
    jar.set(LANGUAGE_COOKIE, language, PREFERENCE_COOKIE_OPTIONS);
  }
  const token = await currentSessionToken();
  if (token === null) {
    return;
  }
  const stored = await storePreferences(token, {
    ...(theme === null ? {} : { theme }),
    ...(language === null ? {} : { language }),
  });
  if (!stored.ok) {
    // In the language just chosen, when it was the language that changed.
    const t = translator(language ?? (await currentPreferences()).language);
    await flash('danger', t('account.preferencesNotStored'));
  }
}
