'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { problemFields, translator } from '@/messages';
import { LANGUAGE_COOKIE, PREFERENCE_COOKIE_OPTIONS, THEME_COOKIE, currentPreferences, languageFrom, themeFrom } from '@/preferences';
import { storePreferences } from '@/server/accounts';
import { flash } from '@/server/flash';
import { PATH_HEADER, currentPath, currentSessionToken, endedPath, renewPath } from '@/server/session-cookies';

/**
 * The Server Action behind PreferencesForm, in the account menu, on the Account page and on the signed-out screens. It
 * sets each cookie whose submitted value is on its allowlist and ignores anything else, so the choice applies at once;
 * Next.js then renders the page again with the new cookies. Signed in (Story 8.4), it also stores the choice on the
 * account, so the next sign-in elsewhere gets it; when that fails the cookie stays set and a toast says the choice is
 * kept only in this browser; an ended session goes through `/sign-in/ended` and a risen seal version through
 * `/session/renew`, both back to this page, with the cookie already set (on the landing page an ended session changes
 * nothing, Story 10.1). The proxy (src/proxy.ts) and Next.js both refuse a cross-origin POST before it gets here.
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
    const { code } = problemFields(stored.problem);
    if (code === 'session.required') {
      if ((await headers()).get(PATH_HEADER)?.split('?')[0] === '/') {
        // The landing page treats an ended session as signed out, without a notice: the cookies set above are enough.
        return;
      }
      redirect(endedPath(await currentPath()));
    }
    if (code === 'session.renewal_required') {
      redirect(renewPath(await currentPath()));
    }
    // In the language just chosen, when it was the language that changed.
    const t = translator(language ?? (await currentPreferences()).language);
    await flash('danger', t('account.preferencesNotStored'));
  }
}
