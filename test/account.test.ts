import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SetCall = { name: string; value: string; options: Record<string, unknown> };
let setCalls: SetCall[] = [];
let cookieJar: Record<string, string> = {};
let requestPath: string | null = null;
vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      ...(requestPath === null ? {} : { 'x-gmshield-path': requestPath }),
    }),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      setCalls.push({ name, value, options });
      cookieJar[name] = value;
    },
  }),
}));

// The export card's refresher (Story 8.6 part B) asks for the router; the page's redirects stay Next's own.
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const { NextRequest } = await import('next/server');
const accounts = await import('@/server/accounts');
const { LANGUAGE_COOKIE, THEME_COOKIE, setPreferenceCookies } = await import('@/preferences');
const { savePreferences } = await import('@/app/preferences-action');
const { changePasswordAction, deleteAccountAction, requestExportAction, startAccountDeletionAction } = await import(
  '@/app/(signed-in)/account/actions'
);
const { INITIAL_CHANGE_PASSWORD_FORM } = await import('@/app/(signed-in)/account/form-state');
const { default: SignInPage } = await import('@/app/sign-in/page');
const { default: AccountPage } = await import('@/app/(signed-in)/account/page');
const { GET: callback } = await import('@/app/auth/google/callback/route');
const { GET: signedOutReturn } = await import('@/app/sign-in/return/route');
const { signedOutPath } = await import('@/server/session-cookies');
const { completeSignInAction, passwordSignInAction } = await import('@/app/sign-in/actions');
const { INITIAL_PASSWORD_SIGN_IN_FORM, INITIAL_USERNAME_FORM } = await import('@/app/sign-in/form-state');
const { confirmSignUpAction } = await import('@/app/confirm/actions');
const { INITIAL_CONFIRM_FORM } = await import('@/app/confirm/form-state');
const { resetPasswordAction } = await import('@/app/reset-password/actions');
const { INITIAL_RESET_PASSWORD_FORM } = await import('@/app/reset-password/form-state');
const { FLASH_COOKIE } = await import('@/flash-cookie');
const { renderToStaticMarkup } = await import('react-dom/server');
const { captureOutput } = await import('./support/capture');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const NEW_SESSION = 'newSessionTokenDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
const ATTEMPT = 'attemptTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const LINK_TOKEN = 'linkTokenFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF';
/** Low-entropy phrases, so Gitleaks reads no secret. */
const PHRASE = 'aaaa bbbb cccc';
const NEW_PHRASE = 'aaaa bbbb gggg';
const EMAIL = 'ana@example.test';
const CREDENTIAL = 'configured-service-credential-0123456789';
const SESSION_COOKIE = '__Host-gmshield-session';
const BASE_GRANT = { sessionToken: NEW_SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 };
const ACCOUNT = { username: 'mestre_ana', email: EMAIL, hasPassword: true, hasGoogle: false, tier: 'ordinary', language: null, theme: null };
const PREFERENCE_OPTIONS = { secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 31_536_000 };
/** Story 8.6 part B: the export card's list of originals, as the page asks for its first page. */
const ORIGINALS_URL = '/api/v1/materials?state=ready&state=needs_review&limit=10';
const EXPORT_ID = '0190a0b0-0000-7000-8000-0000000000e1';
const BOOK = '0190a0b0-0000-7000-8000-000000000003';
const NOTES = '0190a0b0-0000-7000-8000-000000000004';
const material = (id: string, name: string, state: string) => ({ id, name, state, kind: 'rulebook', actions: [], version: 0, belonging: { campaign: null, systems: [] }, serving: null, superseded: [], original: null });
const ORIGINALS = { items: [material(BOOK, 'Livro do Jogador.pdf', 'ready'), material(NOTES, 'Notas <da> sessão.md', 'needs_review')], total: 2 };
const exportOf = (state: 'preparing' | 'ready' | 'failed') => ({
  id: EXPORT_ID,
  state,
  requestedAt: '2026-12-01T12:00:00Z',
  readyAt: state === 'ready' ? '2026-12-01T12:00:05Z' : null,
  expiresAt: '2026-12-02T12:00:00Z',
  sizeBytes: state === 'ready' ? 1_234_567 : null,
});

/** The URL a `redirect()` call threw, or null. */
async function redirectOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    const digest = String((error as { digest?: unknown }).digest ?? '');
    if (!digest.startsWith('NEXT_REDIRECT')) {
      throw error;
    }
    return digest.split(';').slice(2, -2).join(';');
  }
}

let backend: Scripted | undefined;
async function withBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  await backend?.close();
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  return backend;
}

function problem(status: number, code: string, params: Record<string, number | readonly string[]> = {}) {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params, traceId: 't' } };
}

/** Story 9.3: an ordinary account's use. */
const USAGE = {
  unlimited: false,
  fileBytes: 100 * 1024 ** 2,
  storage: { value: 500 * 1024 ** 2, used: 450 * 1024 ** 2, resetsAt: null },
  pages: { value: 500, used: 395, resetsAt: '2027-01-01T03:00:00Z' },
  questions: { value: 50, used: 50, resetsAt: '2026-12-04T03:00:00Z' },
};
/** The export card's reads: no export yet, and two materials with an original. */
const EXPORT_ROUTES = {
  'GET /api/v1/account/export': problem(404, 'request.not_found'),
  [`GET ${ORIGINALS_URL}`]: { status: 200, body: ORIGINALS },
};

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) {
    data.set(name, value);
  }
  return data;
}

function signedIn(extra: Record<string, string> = {}): void {
  cookieJar = { [SESSION_COOKIE]: `${SESSION}.1`, ...extra };
}

/** The preference cookies a call wrote, by name. */
function preferenceWrites(): Record<string, string> {
  return Object.fromEntries(setCalls.filter((call) => call.name === THEME_COOKIE || call.name === LANGUAGE_COOKIE).map((call) => [call.name, call.value]));
}

beforeEach(() => {
  setCalls = [];
  cookieJar = {};
  requestPath = null;
  revalidatePath.mockClear();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the backend calls (Story 8.4)', () => {
  it('send the session in X-Session-Token and the values in JSON bodies, logging no password or token', async () => {
    const server = await withBackend({
      'GET /api/v1/account': { status: 200, body: ACCOUNT },
      'PATCH /api/v1/account/preferences': { status: 204 },
      'POST /api/v1/account/password': { status: 200, body: BASE_GRANT },
    });
    const output = captureOutput();
    expect(await accounts.accountDetails(SESSION)).toEqual({ ok: true, data: ACCOUNT });
    expect(await accounts.storePreferences(SESSION, { theme: 'dark' })).toMatchObject({ ok: true });
    expect(await accounts.changePassword(SESSION, { currentPassword: PHRASE, newPassword: NEW_PHRASE, language: 'en' })).toEqual({
      ok: true,
      data: BASE_GRANT,
    });
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([
      ['GET', '/api/v1/account'],
      ['PATCH', '/api/v1/account/preferences'],
      ['POST', '/api/v1/account/password'],
    ]);
    expect(JSON.parse(server.calls[1]!.body)).toEqual({ theme: 'dark' });
    expect(JSON.parse(server.calls[2]!.body)).toEqual({ currentPassword: PHRASE, newPassword: NEW_PHRASE, language: 'en' });
    for (const call of server.calls) {
      expect(call.headers['x-session-token']).toBe(SESSION);
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    }
    const logged = JSON.stringify(output.lines());
    for (const secret of [PHRASE, NEW_PHRASE, SESSION, NEW_SESSION, EMAIL]) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe('the preferences (Story 8.4)', () => {
  it('signed in: the cookie is set at once and the one changed value is stored on the account', async () => {
    signedIn();
    const server = await withBackend({ 'PATCH /api/v1/account/preferences': { status: 204 } });
    await savePreferences(form({ theme: 'dark' }));
    expect(setCalls).toEqual([{ name: THEME_COOKIE, value: 'dark', options: PREFERENCE_OPTIONS }]);
    expect(server.calls.map((call) => [call.method, call.url, JSON.parse(call.body)])).toEqual([
      ['PATCH', '/api/v1/account/preferences', { theme: 'dark' }],
    ]);
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    setCalls = [];
    await savePreferences(form({ language: 'en' }));
    expect(JSON.parse(server.calls[1]!.body)).toEqual({ language: 'en' });
    expect(setCalls.map((call) => call.name)).toEqual([LANGUAGE_COOKIE]);
  });

  it('a store that fails keeps the cookie and says so in a toast, in the language just chosen', async () => {
    signedIn();
    await withBackend({ 'PATCH /api/v1/account/preferences': problem(503, 'server.unavailable') });
    await savePreferences(form({ language: 'en' }));
    expect(cookieJar[LANGUAGE_COOKIE]).toBe('en');
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)?.value).toBe(
      'danger.The preference applies in this browser, but it was not saved to the account. Try again in a moment.',
    );
    setCalls = [];
    await withBackend({ 'PATCH /api/v1/account/preferences': problem(503, 'server.unavailable') });
    await savePreferences(form({ theme: 'light' }));
    expect(cookieJar[THEME_COOKIE]).toBe('light');
    // The language stays the cookie's.
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)?.value).toMatch(/^danger\.The preference applies/);
  });

  it('an ended session goes through /sign-in/ended back to the page, the cookie kept', async () => {
    signedIn();
    requestPath = '/account';
    await withBackend({ 'PATCH /api/v1/account/preferences': problem(401, 'session.required') });
    expect(await redirectOf(() => savePreferences(form({ theme: 'dark' })))).toBe('/sign-in/ended?next=%2Faccount');
    expect(cookieJar[THEME_COOKIE]).toBe('dark');
    expect(setCalls.some((call) => call.name === FLASH_COOKIE)).toBe(false);
  });

  it('an ended session on the landing page changes nothing but the cookie, without a notice (Story 10.1)', async () => {
    signedIn();
    await withBackend({ 'PATCH /api/v1/account/preferences': problem(401, 'session.required') });
    for (const path of ['/', '/?utm=x']) {
      requestPath = path;
      setCalls = [];
      await savePreferences(form({ language: 'en' }));
      expect(setCalls.map((call) => call.name), path).toEqual([LANGUAGE_COOKIE]);
    }
  });

  it('a risen seal version goes through /session/renew back to the page, the cookie kept', async () => {
    signedIn();
    requestPath = '/systems';
    await withBackend({ 'PATCH /api/v1/account/preferences': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => savePreferences(form({ language: 'en' })))).toBe('/session/renew?next=%2Fsystems');
    expect(cookieJar[LANGUAGE_COOKIE]).toBe('en');
    expect(setCalls.some((call) => call.name === FLASH_COOKIE)).toBe(false);
  });

  it('signed out, or with nothing on the allowlist, nothing reaches the backend', async () => {
    const server = await withBackend({ 'PATCH /api/v1/account/preferences': { status: 204 } });
    await savePreferences(form({ theme: 'dark' }));
    expect(cookieJar[THEME_COOKIE]).toBe('dark');
    signedIn();
    await savePreferences(form({ theme: 'pink', language: 'fr' }));
    expect(server.calls).toEqual([]);
  });

  it('a grant writes each stored value into its cookie; null, absent or off the allowlist leaves the cookie alone', () => {
    const calls: [string, string][] = [];
    const target = { set: (name: string, value: string) => calls.push([name, value]) };
    setPreferenceCookies(target, { language: 'en', theme: 'dark' });
    expect(calls).toEqual([
      [THEME_COOKIE, 'dark'],
      [LANGUAGE_COOKIE, 'en'],
    ]);
    calls.length = 0;
    for (const grant of [{}, { language: null, theme: null }, { language: 'fr', theme: 'pink' }]) {
      setPreferenceCookies(target, grant);
    }
    expect(calls).toEqual([]);
    setPreferenceCookies(target, { theme: 'light' });
    expect(calls).toEqual([[THEME_COOKIE, 'light']]);
  });
});

describe('every sign-in replaces the preference cookies with the stored values (Story 8.4)', () => {
  const STORED = { ...BASE_GRANT, language: 'en', theme: 'dark' };

  it('password sign-in: stored values replace the cookies; a grant without them leaves the cookies', async () => {
    cookieJar = { [THEME_COOKIE]: 'illustrated', [LANGUAGE_COOKIE]: 'pt-BR' };
    await withBackend({ 'POST /api/v1/sign-in/password': { status: 200, body: { outcome: 'signed_in', session: STORED } } });
    await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE })));
    expect(preferenceWrites()).toEqual({ [THEME_COOKIE]: 'dark', [LANGUAGE_COOKIE]: 'en' });
    expect(cookieJar[THEME_COOKIE]).toBe('dark');

    setCalls = [];
    cookieJar = { [THEME_COOKIE]: 'illustrated' };
    await withBackend({ 'POST /api/v1/sign-in/password': { status: 200, body: { outcome: 'signed_in', session: BASE_GRANT } } });
    await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE })));
    expect(preferenceWrites()).toEqual({});
    expect(cookieJar[THEME_COOKIE]).toBe('illustrated');
  });

  it('the username step, a confirmation and a recovery write them too', async () => {
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT };
    await withBackend({ 'POST /api/v1/sign-in/complete': { status: 200, body: { ...BASE_GRANT, theme: 'light' } } });
    await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, form({ username: 'mestre_ana', terms: 'accepted' })));
    expect(preferenceWrites()).toEqual({ [THEME_COOKIE]: 'light' });

    setCalls = [];
    await withBackend({ 'POST /api/v1/sign-up/confirm': { status: 200, body: STORED } });
    await redirectOf(() => confirmSignUpAction(INITIAL_CONFIRM_FORM, form({ token: LINK_TOKEN, password: PHRASE })));
    expect(preferenceWrites()).toEqual({ [THEME_COOKIE]: 'dark', [LANGUAGE_COOKIE]: 'en' });

    setCalls = [];
    await withBackend({ 'POST /api/v1/password-recovery/reset': { status: 200, body: { ...BASE_GRANT, language: 'en', theme: null } } });
    await redirectOf(() => resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, form({ token: LINK_TOKEN, password: PHRASE })));
    expect(preferenceWrites()).toEqual({ [LANGUAGE_COOKIE]: 'en' });
  });

  it('the Google callback sets them on its response; without them it sets neither', async () => {
    await withBackend({ 'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'signed_in', session: STORED } } });
    const request = () =>
      callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', { headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}` } }));
    let written = (await request()).headers.getSetCookie();
    expect(written.find((line) => line.startsWith(`${THEME_COOKIE}=`))).toMatch(/^__Host-gmshield-theme=dark; Path=\/; .*Max-Age=31536000; Secure; HttpOnly; SameSite=lax$/i);
    expect(written.find((line) => line.startsWith(`${LANGUAGE_COOKIE}=`))).toMatch(/^__Host-gmshield-lang=en;/);
    await withBackend({ 'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'signed_in', session: BASE_GRANT } } });
    written = (await request()).headers.getSetCookie();
    expect(written.some((line) => line.startsWith(`${THEME_COOKIE}=`) || line.startsWith(`${LANGUAGE_COOKIE}=`))).toBe(false);
  });
});

describe('"Salvar senha" on /account (Story 8.4)', () => {
  function passwords(current: string, next: string): FormData {
    return form({ username: 'mestre_ana', currentPassword: current, newPassword: next });
  }

  it('accepted: the new session replaces the cookie, the stored preferences too, a toast, and back to /account', async () => {
    signedIn({ [LANGUAGE_COOKIE]: 'pt-BR' });
    const server = await withBackend({ 'POST /api/v1/account/password': { status: 200, body: { ...BASE_GRANT, theme: 'dark' } } });
    const output = captureOutput();
    expect(await redirectOf(() => changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, passwords(` ${PHRASE}`, NEW_PHRASE)))).toBe('/account');
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([['POST', '/api/v1/account/password']]);
    // The passwords are sent as typed, with the interface's language; the username field is for password managers only.
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ currentPassword: ` ${PHRASE}`, newPassword: NEW_PHRASE, language: 'pt-BR' });
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    const session = setCalls.find((call) => call.name === SESSION_COOKIE);
    expect(session?.value).toMatch(new RegExp(`^${NEW_SESSION}\\.\\d+$`));
    expect(session?.options).toMatchObject({ secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 604800 });
    expect(preferenceWrites()).toEqual({ [THEME_COOKIE]: 'dark' });
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)?.value).toBe('success.Senha alterada.');
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    const logged = JSON.stringify(output.lines());
    for (const secret of [PHRASE, NEW_PHRASE, SESSION, NEW_SESSION]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('the toast follows the language the grant brings, over the cookie', async () => {
    signedIn({ [LANGUAGE_COOKIE]: 'pt-BR' });
    await withBackend({ 'POST /api/v1/account/password': { status: 200, body: { ...BASE_GRANT, language: 'en' } } });
    expect(await redirectOf(() => changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, passwords(PHRASE, NEW_PHRASE)))).toBe('/account');
    expect(preferenceWrites()).toEqual({ [LANGUAGE_COOKIE]: 'en' });
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)?.value).toBe('success.Password changed.');
  });

  it('a refusal comes back under its field, or above the form, with no cookie and no password in the state', async () => {
    signedIn();
    const cases: [ReturnType<typeof problem>, string, 'current' | 'new' | null][] = [
      [problem(400, 'request.current_password_wrong'), 'A senha atual está incorreta.', 'current'],
      [problem(400, 'request.password_too_short', { min: 12 }), 'A senha precisa ter pelo menos 12 caracteres.', 'new'],
      [problem(400, 'request.password_too_long', { max: 128 }), 'A senha pode ter até 128 caracteres.', 'new'],
      [problem(400, 'request.password_too_simple', { missing: ['uppercase', 'digit', 'special'] }), 'A senha precisa de uma letra maiúscula, um número e um caractere especial.', 'new'],
      [problem(400, 'request.password_breached'), 'Esta senha aparece em vazamentos conhecidos. Escolha outra.', 'new'],
      [problem(400, 'request.password_not_set'), 'Esta conta entra com Google e não tem senha.', null],
      [problem(503, 'server.unavailable'), 'O serviço está indisponível agora. Tente de novo em instantes.', null],
    ];
    for (const [answer, text, field] of cases) {
      await withBackend({ 'POST /api/v1/account/password': answer });
      const state = await changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, passwords(PHRASE, 'curta'));
      expect(state, answer.body.code).toEqual({ error: text, field });
      expect(JSON.stringify(state)).not.toContain('curta');
      expect(JSON.stringify(state)).not.toContain(PHRASE);
    }
    expect(setCalls).toEqual([]);
  });

  it('an ended session goes through /sign-in/ended, a risen seal version through /session/renew, both back to /account', async () => {
    signedIn();
    await withBackend({ 'POST /api/v1/account/password': problem(401, 'session.required') });
    expect(await redirectOf(() => changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, passwords(PHRASE, NEW_PHRASE)))).toBe(
      '/sign-in/ended?next=%2Faccount',
    );
    await withBackend({ 'POST /api/v1/account/password': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, passwords(PHRASE, NEW_PHRASE)))).toBe(
      '/session/renew?next=%2Faccount',
    );
    cookieJar = {};
    expect(await redirectOf(() => changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, passwords(PHRASE, NEW_PHRASE)))).toBe(
      '/sign-in/ended?next=%2Faccount',
    );
  });
});

describe('a signed-out visit to a signed-in page comes back to it after the sign-in (Story 8.4)', () => {
  function visit(next: string | null) {
    const query = next === null ? '' : `?next=${encodeURIComponent(next)}`;
    return signedOutReturn(new NextRequest(`http://localhost:3000/sign-in/return${query}`));
  }

  it('/sign-in/return keeps a safe page in the return cookie and goes to /sign-in with no notice', () => {
    expect(signedOutPath('/account')).toBe('/sign-in/return?next=%2Faccount');
    const response = visit('/account');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/sign-in');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const written = response.headers.getSetCookie();
    expect(written).toHaveLength(1);
    expect(written[0]).toMatch(/^__Host-gmshield-return=%2Faccount; Path=\/; (Expires=[^;]+; )?Max-Age=3600; Secure; HttpOnly; SameSite=lax$/i);
  });

  it('/, a missing next or an unsafe one clears the return cookie; the session cookie is never touched', () => {
    for (const next of ['/', null, '//evil.example/x', 'https://evil.example', '/sign-in/ended', '/api/v1/me']) {
      const response = visit(next);
      expect(response.headers.get('location'), String(next)).toBe('/sign-in');
      const written = response.headers.getSetCookie();
      expect(written, String(next)).toHaveLength(1);
      expect(written[0]).toMatch(/^__Host-gmshield-return=; Path=\/; (Expires=[^;]+; )?Max-Age=0;/i);
    }
  });

  it('a password sign-in then lands on the kept page and clears the return cookie', async () => {
    cookieJar = { '__Host-gmshield-return': '/account' };
    await withBackend({ 'POST /api/v1/sign-in/password': { status: 200, body: { outcome: 'signed_in', session: BASE_GRANT } } });
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE })))).toBe(
      '/account',
    );
    expect(setCalls.find((call) => call.name === '__Host-gmshield-return')).toMatchObject({ value: '', options: { maxAge: 0 } });
  });
});

describe('/account (Story 8.4)', () => {
  it('a password account: its facts, the password form with "Salvar senha" the one solid pill, the preferences and the links', async () => {
    signedIn({ [THEME_COOKIE]: 'dark' });
    const server = await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT }, ...EXPORT_ROUTES });
    const html = renderToStaticMarkup(await AccountPage());
    // The account first; then, side by side, the export card's two reads (Story 8.6 part B), the use (Story 9.3) and the
    // first-run state of the "Guia de início" card (Story 10.5).
    expect(server.calls.map((call) => [call.method, call.url])[0]).toEqual(['GET', '/api/v1/account']);
    expect(server.calls.map((call) => [call.method, call.url]).slice(1)).toEqual(
      expect.arrayContaining([['GET', '/api/v1/account/export'], ['GET', ORIGINALS_URL], ['GET', '/api/v1/account/usage'], ['GET', '/api/v1/me']]),
    );
    expect(server.calls).toHaveLength(5);
    expect(html).toMatch(/<h1[^>]*>Conta<\/h1>/);
    for (const text of ['mestre_ana', EMAIL, 'Formas de entrar', '>Senha<', 'Plano', 'Comum', 'Senha atual', 'Nova senha', 'Pelo menos 12 caracteres']) {
      expect(html, text).toContain(text);
    }
    expect(html).toMatch(/autocomplete="current-password"/i);
    expect(html).toMatch(/autocomplete="new-password"/i);
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(html).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Salvar senha</);
    // The theme and language form, the current choice pressed.
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<[^>]+>)*Escuro/);
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
    expect(setCalls).toEqual([]);
  });

  it('Story 9.3: the four limits with their use, and when pages and questions reset, in Brasília time', async () => {
    signedIn();
    const routes = { 'GET /api/v1/account': { status: 200, body: ACCOUNT }, 'GET /api/v1/account/usage': { status: 200, body: USAGE } };
    await withBackend(routes);
    const html = renderToStaticMarkup(await AccountPage());
    for (const text of ['Uso e limites', 'até 100 MB', '450 MB de 500 MB', '395 de 500 páginas', '50 de 50 perguntas', 'Zera em 1 de jan., 00:00', 'Zera em 4 de dez., 00:00']) {
      expect(html, text).toContain(text);
    }
    const levels = [...html.matchAll(/data-limit="(\w+)" data-level="(\w+)"/g)].map((match) => [match[1], match[2]]);
    expect(levels).toEqual([['storage', 'warning'], ['pages', 'normal'], ['questions', 'reached']]);
    // The file size has its value only; storage never resets.
    expect(html.match(/<progress/g)).toHaveLength(3);
    expect(html.match(/Zera em/g)).toHaveLength(2);
    expect(html).not.toContain('Sem limites');
    await backend?.close();

    signedIn({ [LANGUAGE_COOKIE]: 'en' });
    await withBackend(routes);
    const english = renderToStaticMarkup(await AccountPage());
    expect(english).toContain('395 of 500 pages');
    expect(english).toContain('Resets on Jan 1, 00:00');
  });

  it('Story 9.3: an allowlisted account reads "Sem limites" and no meter; a use that cannot be read says so, the page works', async () => {
    signedIn();
    await withBackend({
      'GET /api/v1/account': { status: 200, body: { ...ACCOUNT, tier: 'allowlisted' } },
      'GET /api/v1/account/usage': { status: 200, body: { ...USAGE, unlimited: true } },
    });
    let html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain('Sem limites');
    expect(html).not.toContain('<progress');
    await backend?.close();

    await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT }, 'GET /api/v1/account/usage': problem(503, 'server.unavailable') });
    html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain('O uso da conta não está disponível agora.');
    expect(html).not.toContain('<progress');
    expect(html).toContain('Salvar senha');
  });

  it('a Google-only account says it signs in with Google and has no password form; in English too', async () => {
    signedIn({ [LANGUAGE_COOKIE]: 'en' });
    await withBackend({ 'GET /api/v1/account': { status: 200, body: { ...ACCOUNT, hasPassword: false, hasGoogle: true, tier: 'allowlisted' } } });
    const html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain('This account signs in with Google. It has no password to change.');
    expect(html).not.toContain('type="password"');
    expect(html).not.toContain('data-variant="solid"');
    expect(html).toContain('Ways to sign in');
    // Story 9.1: the allowlisted tier in words; a tier the interface does not name is shown as the backend spells it.
    expect(html).toContain('<dd>Allowlisted</dd>');
    await backend?.close();
    signedIn();
    await withBackend({ 'GET /api/v1/account': { status: 200, body: { ...ACCOUNT, tier: 'allowlisted' } } });
    expect(renderToStaticMarkup(await AccountPage())).toContain('<dd>Lista de permissão</dd>');
    await backend?.close();
    await withBackend({ 'GET /api/v1/account': { status: 200, body: { ...ACCOUNT, tier: 'future_tier' } } });
    expect(renderToStaticMarkup(await AccountPage())).toContain('<dd>future_tier</dd>');
  });

  it('without a session cookie: the quiet way back to the sign-in screen, before any backend call', async () => {
    const server = await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT } });
    expect(await redirectOf(() => AccountPage())).toBe('/sign-in/return?next=%2Faccount');
    expect(server.calls).toEqual([]);
  });

  it('an ended session goes through /sign-in/ended and a risen seal version through /session/renew', async () => {
    signedIn();
    await withBackend({ 'GET /api/v1/account': problem(401, 'session.required') });
    expect(await redirectOf(() => AccountPage())).toBe('/sign-in/ended?next=%2Faccount');
    await withBackend({ 'GET /api/v1/account': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => AccountPage())).toBe('/session/renew?next=%2Faccount');
  });

  it('with the backend away it says why, and the preferences and links still show', async () => {
    signedIn();
    await withBackend({ 'GET /api/v1/account': problem(503, 'server.unavailable') });
    const html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain('O serviço está indisponível agora.');
    expect(html).not.toContain('type="password"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('aria-pressed');
  });
});

describe('the "Exportar dados" card on /account (Story 8.6 part B)', () => {
  async function page(exported: unknown, originals: unknown = { status: 200, body: ORIGINALS }, url = ORIGINALS_URL, query: Record<string, string> = {}) {
    await withBackend({
      'GET /api/v1/account': { status: 200, body: ACCOUNT },
      'GET /api/v1/account/export': exported as { status: number; body: unknown },
      [`GET ${url}`]: originals as { status: number; body: unknown },
    });
    return renderToStaticMarkup(await AccountPage({ searchParams: Promise.resolve(query) }));
  }

  it('with no export: "Preparar exportação" in a form, between the password and the preferences, and the originals', async () => {
    signedIn();
    const html = await page(problem(404, 'request.not_found'));
    expect(html).toMatch(/<h2[^>]*id="account-export"[^>]*>Exportar dados<\/h2>/);
    expect(html.indexOf('Exportar dados')).toBeGreaterThan(html.indexOf('Salvar senha'));
    expect(html.indexOf('Exportar dados')).toBeLessThan(html.indexOf('Preferências'));
    expect(html).toMatch(/<form[^>]*>(<[^>]+>)*Preparar exportação</);
    expect(html).toMatch(/data-export-submit=""[^>]*>Preparar exportação</);
    // Still one solid pill on the screen: the password's.
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(html).toContain('Originais dos materiais');
    expect(html).toContain('Os arquivos originais não vão no ZIP.');
    for (const [id, name] of [[BOOK, 'Livro do Jogador.pdf'], [NOTES, 'Notas &lt;da&gt; sessão.md']]) {
      expect(html).toContain(`href="/api/v1/materials/${id}/original" download="" aria-label="Baixar original de ${name}"`);
      expect(html).toContain(`>${name}</span>`);
    }
  });

  it('preparing: it says so, with no action', async () => {
    signedIn();
    const html = await page({ status: 200, body: exportOf('preparing') });
    expect(html).toMatch(/role="status"[^>]*data-export-state="preparing"[^>]*>Preparando a exportação\. Esta página se atualiza sozinha/);
    expect(html).not.toContain('Preparar exportação');
    expect(html).not.toContain('Baixar exportação');
  });

  it('ready: "Baixar exportação" (ZIP, its size) to the relay route and until when; in English too', async () => {
    signedIn();
    const html = await page({ status: 200, body: exportOf('ready') });
    expect(html).toContain(`href="/api/v1/account/exports/${EXPORT_ID}/file" download="" aria-label="Baixar exportação (ZIP, 1,2 MB)">Baixar exportação</a>`);
    expect(html).toMatch(/Disponível até <time datetime="2026-12-02T12:00:00Z">[^<]*12:00[^<]*UTC<\/time>\. Ela é apagada depois do primeiro download completo\./i);
    expect(html).not.toContain('Preparar exportação');

    signedIn({ [LANGUAGE_COOKIE]: 'en' });
    const english = await page({ status: 200, body: exportOf('ready') });
    expect(english).toContain('>Export data</h2>');
    expect(english).toContain('aria-label="Download export (ZIP, 1.2 MB)">Download export</a>');
    expect(english).toMatch(/Available until <time datetime="2026-12-02T12:00:00Z">[^<]*UTC<\/time>\. It is deleted after its first complete download\./i);
    expect(english).toContain('Originals of your materials');
    expect(english).toContain(`aria-label="Download the original of Livro do Jogador.pdf">Download original</a>`);
  });

  it('failed: it says so and offers "Tentar de novo"', async () => {
    signedIn();
    const html = await page({ status: 200, body: exportOf('failed') });
    expect(html).toContain('Não foi possível preparar a exportação.');
    expect(html).toMatch(/<form[^>]*>(<[^>]+>)*Tentar de novo</);
    expect(html).not.toContain('Baixar exportação');
  });

  it('pages the originals on their own query field, and says so when none has one or the list fails', async () => {
    signedIn();
    const many = { items: ORIGINALS.items, total: 25 };
    const second = '/api/v1/materials?state=ready&state=needs_review&limit=10&offset=10';
    const html = await page(problem(404, 'request.not_found'), { status: 200, body: many }, second, { originals: '2' });
    expect(html).toContain('href="/account?originals=3"');
    expect(html).toContain('rel="prev" href="/account"');

    const none = await page(problem(404, 'request.not_found'), { status: 200, body: { items: [], total: 0 } });
    expect(none).toContain('Nenhum material tem um original para baixar.');

    const failed = await page(problem(404, 'request.not_found'), problem(503, 'server.unavailable'));
    expect(failed).toContain('O serviço está indisponível agora.');
    expect(failed).toContain('Preparar exportação');
  });

  it('Story 8.6 part C: the page renders the download status and the "removida" line empty; the browser fills them', async () => {
    signedIn();
    const ready = await page({ status: 200, body: exportOf('ready') });
    // An empty status region before the link, so a screen reader reads the download's status when a click fills it.
    expect(ready).toMatch(/<p class="[^"]*" role="status" data-export-download=""><\/p><a [^>]*href="\/api\/v1\/account\/exports\/[^"]+\/file" download=""/);
    expect(ready).not.toContain('Baixando a exportação');
    expect(ready).not.toContain('Baixar de novo');

    const none = await page(problem(404, 'request.not_found'));
    expect(none).toContain('data-export-state="none"');
    // The "removida" status is in the page empty: the browser fills it after a download this tab started.
    expect(none).toMatch(/role="status" data-export-downloaded=""><\/p>/);
    expect(none).not.toContain('A exportação foi removida');
  });

  it('an export that cannot be read says why, and the originals still show', async () => {
    signedIn();
    const html = await page(problem(503, 'server.unavailable'));
    expect(html).toContain('O serviço está indisponível agora.');
    expect(html).not.toContain('Preparar exportação');
    expect(html).toContain('Livro do Jogador.pdf');
  });
});

describe('"Preparar exportação" on /account (Story 8.6 part B)', () => {
  it('accepted: the language goes in the body, the page is rendered again, a toast, and back to /account', async () => {
    signedIn({ [LANGUAGE_COOKIE]: 'en' });
    const server = await withBackend({ 'POST /api/v1/account/export': { status: 202, body: exportOf('preparing') } });
    expect(await redirectOf(() => requestExportAction())).toBe('/account');
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([['POST', '/api/v1/account/export']]);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ language: 'en' });
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(revalidatePath).toHaveBeenCalledWith('/account');
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)?.value).toBe('success.Export being prepared.');
  });

  it('a refusal is a toast saying why; an ended session goes through /sign-in/ended, a risen seal version through /session/renew', async () => {
    signedIn();
    await withBackend({ 'POST /api/v1/account/export': problem(503, 'server.unavailable') });
    expect(await redirectOf(() => requestExportAction())).toBe('/account');
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)?.value).toBe(
      'danger.O serviço está indisponível agora. Tente de novo em instantes.',
    );
    await withBackend({ 'POST /api/v1/account/export': problem(401, 'session.required') });
    expect(await redirectOf(() => requestExportAction())).toBe('/sign-in/ended?next=%2Faccount');
    await withBackend({ 'POST /api/v1/account/export': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => requestExportAction())).toBe('/session/renew?next=%2Faccount');
    cookieJar = {};
    expect(await redirectOf(() => requestExportAction())).toBe('/sign-in/ended?next=%2Faccount');
  });
});

/** Story 8.7 part B: the counts of the matrix, one at zero. */
const COUNTS = { systems: 1, campaigns: 2, materials: 0, artifacts: 1, conversations: 3, rolls: 5 };
const RETURN = '__Host-gmshield-return';

describe('the "Excluir conta" card on /account (Story 8.7 part B)', () => {
  async function page(query: Record<string, string> = {}, counts: { status: number; body?: unknown } = { status: 200, body: COUNTS }) {
    const server = await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT }, ...EXPORT_ROUTES, 'GET /api/v1/account/deletion': counts });
    return { server, html: renderToStaticMarkup(await AccountPage({ searchParams: Promise.resolve(query) })) };
  }

  it('the last card before the documents: what goes, the sign-in first, an outlined danger pill in a form; no counts read', async () => {
    signedIn();
    const { server, html } = await page();
    expect(html).toMatch(/<h2[^>]*id="account-delete"[^>]*>Excluir conta<\/h2>/);
    expect(html.indexOf('id="account-delete"')).toBeGreaterThan(html.indexOf('id="account-preferences"'));
    expect(html.indexOf('id="account-delete"')).toBeLessThan(html.indexOf('id="account-legal"'));
    expect(html).toContain('são apagados para sempre, em até 24 horas');
    expect(html).toContain('Não há como desfazer.');
    expect(html).toContain('Antes, você entra de novo, com sua senha ou com o Google.');
    expect(html).toContain('Para guardar uma cópia dos seus dados, prepare antes a exportação acima.');
    expect(html).toMatch(/<form[^>]*>(<[^>]+>)*Excluir conta<\/button><\/form>/);
    expect(html).toMatch(/type="submit"[^>]*data-variant="danger"[^>]*data-account-delete=""[^>]*>Excluir conta</);
    // No dialog and no counts unless the page is the confirmation.
    expect(html).not.toContain('<dialog');
    expect(server.calls.map((call) => call.url)).not.toContain('/api/v1/account/deletion');
    // Still one solid pill on the screen: the password's.
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
  });

  it('in English too, and not at all when the account cannot be read', async () => {
    signedIn({ [LANGUAGE_COOKIE]: 'en' });
    const { html } = await page();
    expect(html).toContain('>Delete account</h2>');
    expect(html).toContain('The account and everything in it are erased for good, within 24 hours');
    expect(html).toContain('First you sign in again, with your password or with Google.');
    expect(html).toContain('To keep a copy of your data, prepare the export above first.');

    signedIn();
    await withBackend({ 'GET /api/v1/account': problem(503, 'server.unavailable') });
    const failed = renderToStaticMarkup(await AccountPage({ searchParams: Promise.resolve({ delete: 'confirm' }) }));
    expect(failed).not.toContain('account-delete');
    expect(failed).not.toContain('<dialog');
  });

  it('?delete=confirm: the counts are read and the dialog names each non-zero one, materials left out', async () => {
    signedIn();
    const { server, html } = await page({ delete: 'confirm' });
    const deletion = server.calls.find((call) => call.url === '/api/v1/account/deletion');
    expect(deletion?.method).toBe('GET');
    expect(deletion?.headers['x-session-token']).toBe(SESSION);
    expect(html).toMatch(/<dialog[^>]*>(<[^>]+>)*Excluir conta\?</);
    expect(html).toContain('Vão junto, para sempre: 1 sistema, 2 campanhas, 1 artefato, 3 conversas e 5 rolagens de dados.');
    expect(html.slice(html.indexOf('<dialog'))).not.toMatch(/materia/);
    expect(html).toContain('>Cancelar<');
    expect(html).toMatch(/data-variant="danger"[^>]*>Excluir conta</);
  });

  it('?delete=confirm with counts that fail: the dialog without numbers', async () => {
    signedIn();
    const { html } = await page({ delete: 'confirm' }, problem(503, 'server.unavailable'));
    expect(html).toContain('<dialog');
    expect(html).toContain('Vão junto, para sempre, todos os seus sistemas, campanhas, materiais, artefatos, conversas e rolagens de dados.');
  });

  it('?delete=confirm signed out, ended or renewed comes back to the confirmation', async () => {
    const server = await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT } });
    const confirm = { searchParams: Promise.resolve({ delete: 'confirm' }) };
    expect(await redirectOf(() => AccountPage(confirm))).toBe('/sign-in/return?next=%2Faccount%3Fdelete%3Dconfirm');
    expect(server.calls).toEqual([]);
    signedIn();
    await withBackend({ 'GET /api/v1/account': problem(401, 'session.required') });
    expect(await redirectOf(() => AccountPage({ searchParams: Promise.resolve({ delete: 'confirm' }) }))).toBe(
      '/sign-in/ended?next=%2Faccount%3Fdelete%3Dconfirm',
    );
    await withBackend({ 'GET /api/v1/account': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => AccountPage({ searchParams: Promise.resolve({ delete: 'confirm' }) }))).toBe(
      '/session/renew?next=%2Faccount%3Fdelete%3Dconfirm',
    );
  });
});

describe('"Excluir conta" starts a fresh sign-in (Story 8.7 part B)', () => {
  it('ends the backend session, expires the cookie, keeps the confirmation to return to, and says why on the sign-in screen', async () => {
    signedIn();
    const server = await withBackend({ 'DELETE /api/v1/session': { status: 204 } });
    expect(await redirectOf(() => startAccountDeletionAction())).toBe('/sign-in?signIn=session.reauthentication_required');
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([['DELETE', '/api/v1/session']]);
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(setCalls.find((call) => call.name === SESSION_COOKIE)).toMatchObject({ value: '', options: { maxAge: 0 } });
    expect(setCalls.find((call) => call.name === RETURN)).toMatchObject({
      value: '/account?delete=confirm',
      // The backend's freshness window, not the usual hour: an abandoned re-sign-in does not outlive it.
      options: { secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 600 },
    });
  });

  it('whatever the backend answers, and without a session too', async () => {
    signedIn();
    await withBackend({ 'DELETE /api/v1/session': problem(503, 'server.unavailable') });
    expect(await redirectOf(() => startAccountDeletionAction())).toBe('/sign-in?signIn=session.reauthentication_required');
    expect(cookieJar[SESSION_COOKIE]).toBe('');
    expect(cookieJar[RETURN]).toBe('/account?delete=confirm');

    setCalls = [];
    cookieJar = {};
    const server = await withBackend({});
    expect(await redirectOf(() => startAccountDeletionAction())).toBe('/sign-in?signIn=session.reauthentication_required');
    expect(server.calls).toEqual([]);
    expect(cookieJar[RETURN]).toBe('/account?delete=confirm');
  });

  it('a password sign-in then lands on the confirmation', async () => {
    cookieJar = { [RETURN]: '/account?delete=confirm' };
    await withBackend({ 'POST /api/v1/sign-in/password': { status: 200, body: { outcome: 'signed_in', session: BASE_GRANT } } });
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE })))).toBe(
      '/account?delete=confirm',
    );
  });

  it('a Google sign-in then lands on the confirmation', async () => {
    await withBackend({ 'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'signed_in', session: BASE_GRANT } } });
    const response = await callback(
      new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
        headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}; ${RETURN}=${encodeURIComponent('/account?delete=confirm')}` },
      }),
    );
    expect(response.headers.get('location')).toBe('/account?delete=confirm');
  });

  it('the sign-in screen says it as a note, not an error; in English too', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'session.reauthentication_required' }) }));
    expect(html).toMatch(/data-status="info"[^>]*>(<[^>]+>)*Aviso<\/span><span[^>]*>Entre de novo para confirmar a exclusão da conta\.</);
    expect(html).not.toContain('data-status="danger"');
    expect(html).toContain('Continuar com Google');

    cookieJar = { [LANGUAGE_COOKIE]: 'en' };
    const english = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'session.reauthentication_required' }) }));
    expect(english).toMatch(/data-status="info"[^>]*>(<[^>]+>)*Note<\/span><span[^>]*>Sign in again to confirm the account deletion\.</);
  });
});

describe('"Excluir conta" in the confirmation (Story 8.7 part B)', () => {
  it('the last administrator stays, and the dialog says why (Story 9.7)', async () => {
    signedIn();
    await withBackend({ 'DELETE /api/v1/account': problem(409, 'request.last_administrator') });
    expect(await deleteAccountAction()).toEqual({
      error: 'Esta é a última conta administradora. Adicione outra à lista de permissão antes.',
      reauthenticate: false,
    });
    expect(cookieJar[SESSION_COOKIE]).not.toBe('');
  });

  it('204: the session and return cookies expire and the sign-in screen says "Conta excluída."', async () => {
    signedIn({ [RETURN]: '/questions' });
    const server = await withBackend({ 'DELETE /api/v1/account': { status: 204 } });
    expect(await redirectOf(() => deleteAccountAction())).toBe('/sign-in?signIn=account.deleted');
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([['DELETE', '/api/v1/account']]);
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(setCalls.find((call) => call.name === SESSION_COOKIE)).toMatchObject({ value: '', options: { maxAge: 0 } });
    expect(setCalls.find((call) => call.name === RETURN)).toMatchObject({ value: '', options: { maxAge: 0 } });
    // No toast: a signed-out screen has none.
    expect(setCalls.find((call) => call.name === FLASH_COOKIE)).toBeUndefined();

    cookieJar = {};
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'account.deleted' }) }));
    expect(html).toMatch(/data-status="success"[^>]*>(<[^>]+>)*Pronto<\/span><span[^>]*>Conta excluída\.</);
    cookieJar = { [LANGUAGE_COOKIE]: 'en' };
    const english = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'account.deleted' }) }));
    expect(english).toContain('Account deleted.');
  });

  it('403 session.reauthentication_required: the alert that asks for a new sign-in, nothing else touched', async () => {
    signedIn();
    await withBackend({ 'DELETE /api/v1/account': problem(403, 'session.reauthentication_required') });
    expect(await deleteAccountAction()).toEqual({
      error: 'Faz mais de 10 minutos que você entrou. Entre de novo para excluir.',
      reauthenticate: true,
    });
    expect(setCalls).toEqual([]);
    signedIn({ [LANGUAGE_COOKIE]: 'en' });
    expect(await deleteAccountAction()).toEqual({
      error: 'You signed in more than 10 minutes ago. Sign in again to delete.',
      reauthenticate: true,
    });
  });

  it('a session problem goes through /sign-in/ended (or /session/renew); any other problem is its text', async () => {
    signedIn();
    await withBackend({ 'DELETE /api/v1/account': problem(401, 'session.required') });
    expect(await redirectOf(() => deleteAccountAction())).toBe('/sign-in/ended?next=%2Faccount%3Fdelete%3Dconfirm');
    await withBackend({ 'DELETE /api/v1/account': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => deleteAccountAction())).toBe('/session/renew?next=%2Faccount%3Fdelete%3Dconfirm');
    await withBackend({ 'DELETE /api/v1/account': problem(503, 'server.unavailable') });
    expect(await deleteAccountAction()).toEqual({
      error: 'O serviço está indisponível agora. Tente de novo em instantes.',
      reauthenticate: false,
    });
    const server = await withBackend({});
    cookieJar = {};
    expect(await redirectOf(() => deleteAccountAction())).toBe('/sign-in/ended?next=%2Faccount%3Fdelete%3Dconfirm');
    expect(server.calls).toEqual([]);
  });

  it('the backend calls log no token', async () => {
    const server = await withBackend({ 'GET /api/v1/account/deletion': { status: 200, body: COUNTS }, 'DELETE /api/v1/account': { status: 204 } });
    const output = captureOutput();
    expect(await accounts.accountDeletionCounts(SESSION)).toEqual({ ok: true, data: COUNTS });
    expect(await accounts.deleteAccount(SESSION)).toMatchObject({ ok: true });
    for (const call of server.calls) {
      expect(call.headers['x-session-token']).toBe(SESSION);
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    }
    expect(JSON.stringify(output.lines())).not.toContain(SESSION);
  });
});
