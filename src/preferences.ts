import { cookies, headers } from 'next/headers';

import { LANGUAGES, languageFor, type Language } from '@/messages';

import { SIDEBAR_COOKIE, sidebarFrom, type SidebarState } from './sidebar-cookie';
import { VIEW_COOKIE, viewsFrom, type ListViews } from './view-cookie';

/**
 * Theme and language: two cookies, read by the server on every request, so the page is rendered in the right theme and
 * never flashes another one. Only values on the allowlists below are ever used. Story 8.4: a signed-in choice is also
 * stored on the account (see `src/app/preferences-action.ts`), and every sign-in writes the account's stored values into
 * these cookies ({@link setPreferenceCookies}); a value the account never chose leaves its cookie alone.
 *
 * Modernization pass (2026-12-10): the illustrated theme is gone. A cookie or an account that still holds `illustrated`
 * is not on the allowlist, so the page is rendered in the default theme (dark) until a theme is chosen again.
 */
export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = 'dark';

export const THEME_COOKIE = '__Host-gmshield-theme';
export const LANGUAGE_COOKIE = '__Host-gmshield-lang';

/** One year; `__Host-` requires `Secure`, `Path=/` and no `Domain`. */
export const PREFERENCE_COOKIE_OPTIONS = {
  secure: true,
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  maxAge: 365 * 24 * 60 * 60,
} as const;

export type Preferences = { readonly theme: Theme; readonly language: Language };

export function themeFrom(value: unknown): Theme | null {
  return THEMES.find((theme) => theme === value) ?? null;
}

export function languageFrom(value: unknown): Language | null {
  return LANGUAGES.find((language) => language === value) ?? null;
}

/** Anything that sets a cookie: the request's cookie jar in a Server Action, or a route's response cookies. */
export type CookieSetter = {
  set(name: string, value: string, options: typeof PREFERENCE_COOKIE_OPTIONS): unknown;
};

/**
 * At sign-in (Story 8.4): writes the account's stored language and theme, from the backend's grant, into their cookies.
 * A value that is absent, null or not on the allowlist leaves its cookie as it is, so the first sign-in after the release
 * keeps what the visitor chose before.
 */
export function setPreferenceCookies(
  target: CookieSetter,
  grant: { readonly language?: unknown; readonly theme?: unknown },
): void {
  const theme = themeFrom(grant.theme);
  const language = languageFrom(grant.language);
  if (theme !== null) {
    target.set(THEME_COOKIE, theme, PREFERENCE_COOKIE_OPTIONS);
  }
  if (language !== null) {
    target.set(LANGUAGE_COOKIE, language, PREFERENCE_COOKIE_OPTIONS);
  }
}

/** The stored choice where it is valid; else the default theme and the browser's language. */
export function preferencesFor(
  stored: { readonly theme?: string | undefined; readonly language?: string | undefined },
  acceptLanguage: string | null | undefined,
): Preferences {
  return {
    theme: themeFrom(stored.theme) ?? DEFAULT_THEME,
    language: languageFrom(stored.language) ?? languageFor(acceptLanguage),
  };
}

/**
 * The sidebar's state on a wide screen (Story 1.11): `__Host-gmshield-sidebar`, defined in `./sidebar-cookie`
 * so that the sidebar, a client component, can write it without importing the server's `next/headers`.
 */
export { SIDEBAR_COOKIE, SIDEBAR_STATES, sidebarFrom, type SidebarState } from './sidebar-cookie';

/** The sidebar's state of the request being rendered (Server Components only). */
export async function currentSidebar(): Promise<SidebarState> {
  return sidebarFrom((await cookies()).get(SIDEBAR_COOKIE)?.value);
}

/**
 * How each list is shown (usability pass, 2026-11-21): `__Host-gmshield-view`, defined in `./view-cookie` so that the
 * "Exibição" menu, a client component, can write it. Server Components only.
 */
export async function currentViews(): Promise<ListViews> {
  return viewsFrom((await cookies()).get(VIEW_COOKIE)?.value);
}

/** The preferences of the request being rendered (Server Components and Server Actions only). */
export async function currentPreferences(): Promise<Preferences> {
  const [jar, requestHeaders] = await Promise.all([cookies(), headers()]);
  return preferencesFor(
    { theme: jar.get(THEME_COOKIE)?.value, language: jar.get(LANGUAGE_COOKIE)?.value },
    requestHeaders.get('accept-language'),
  );
}
