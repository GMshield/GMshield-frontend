import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SetCall = { name: string; value: string; options: Record<string, unknown> };
let setCalls: SetCall[] = [];
let cookieJar: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' }),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      setCalls.push({ name, value, options });
      cookieJar[name] = value;
    },
  }),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const { NextRequest } = await import('next/server');
const accounts = await import('@/server/accounts');
const cookiesModule = await import('@/server/session-cookies');
const { GET: callback } = await import('@/app/auth/google/callback/route');
const { completeSignInAction, passwordSignInAction, signOutAction } = await import('@/app/sign-in/actions');
const { POST: start } = await import('@/app/sign-in/google/route');
const { GET: ended } = await import('@/app/sign-in/ended/route');
const { GET: renewRoute, POST: renewCall } = await import('@/app/session/renew/route');
const { INITIAL_PASSWORD_SIGN_IN_FORM, INITIAL_USERNAME_FORM } = await import('@/app/sign-in/form-state');
const { signInNoticeFrom } = await import('@/app/sign-in/notice');
const { default: SignInPage } = await import('@/app/sign-in/page');
const { default: UsernamePage } = await import('@/app/sign-in/username/page');
const { renderToStaticMarkup } = await import('react-dom/server');
const { TERMS_VERSION } = await import('@/terms');
const { captureOutput } = await import('./support/capture');
const { closedAddress, startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const ATTEMPT = 'attemptTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const RENEWED = 'renewedTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const CREDENTIAL = 'configured-service-credential-0123456789';
/** A session cookie value as Story 1.10 writes it: the token, then its renew-after time. */
const SESSION_VALUE = new RegExp(`^${SESSION}\\.\\d+$`);
const COOKIE = { secure: true, httpOnly: true, sameSite: 'lax', path: '/' };
const EXPIRED = { ...COOKIE, maxAge: 0 };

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
async function useBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  return backend;
}

function problem(status: number, code: string, params: Record<string, number> = {}) {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params, traceId: 't' } };
}

beforeEach(() => {
  setCalls = [];
  cookieJar = {};
  revalidatePath.mockClear();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('cookies and small rules', () => {
  it('names both cookies with __Host- and keeps them HttpOnly, Secure, Lax, for 600 s and 7 days', () => {
    expect(cookiesModule.SIGN_IN_COOKIE).toBe('__Host-gmshield-sign-in');
    expect(cookiesModule.SESSION_COOKIE).toBe('__Host-gmshield-session');
    expect(cookiesModule.SIGN_IN_COOKIE_OPTIONS).toEqual({ ...COOKIE, maxAge: 600 });
    expect(cookiesModule.EXPIRED_COOKIE_OPTIONS).toEqual(EXPIRED);
  });

  it('treats a cookie that cannot be a token as absent, and bounds lifetimes', () => {
    expect(cookiesModule.tokenFrom(ATTEMPT)).toBe(ATTEMPT);
    for (const bad of ['', 'short', 'has space aaaaaaaaaaaaaaaa', 'a'.repeat(129), '<script>aaaaaaaaaaaaaaaa', undefined, null]) {
      expect(cookiesModule.tokenFrom(bad), String(bad)).toBeNull();
    }
    expect(cookiesModule.maxAgeFrom(300, 600)).toBe(300);
    for (const bad of [0, -1, 601, 1.5, '300', null]) {
      expect(cookiesModule.maxAgeFrom(bad, 600), String(bad)).toBe(600);
    }
    // With a limit apart from the fallback: within the limit it is kept, beyond it the fallback.
    expect(cookiesModule.maxAgeFrom(900, 600, 1000)).toBe(900);
    expect(cookiesModule.maxAgeFrom(1001, 600, 1000)).toBe(600);
  });

  it('sends the browser only to Google or to its own callback', () => {
    const google = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=y';
    expect(accounts.safeAuthorizationUrl(google)).toBe(google);
    expect(accounts.safeAuthorizationUrl('/auth/google/callback?state=s&code=c')).toBe('/auth/google/callback?state=s&code=c');
    for (const bad of ['https://evil.example/o/oauth2', 'http://accounts.google.com/x', '//evil.example/auth/google/callback?x', '/elsewhere',
      'https://user@accounts.google.com/x', 'javascript:alert(1)', 42, null]) {
      expect(accounts.safeAuthorizationUrl(bad), String(bad)).toBeNull();
    }
  });

  it('shows only the known sign-in outcomes', () => {
    expect(signInNoticeFrom('request.sign_in_refused')).toBe('request.sign_in_refused');
    expect(signInNoticeFrom('request.invalid')).toBeNull();
    expect(signInNoticeFrom(['request.sign_in_refused'])).toBeNull();
  });
});

describe('the backend calls', () => {
  it('send the session token as X-Session-Token, never a cookie, with the trace', async () => {
    const me = { id: '0190a0b0-0000-7000-8000-0000000000a1', username: 'Mestre' };
    const server = await useBackend({ 'GET /api/v1/me': { status: 200, body: me }, 'DELETE /api/v1/session': { status: 204 } });
    // Story 6.4 part B: the account's id comes with its username.
    expect(await accounts.currentAccount(SESSION)).toEqual({ ok: true, data: me });
    expect(await accounts.endSession(SESSION)).toMatchObject({ ok: true });
    for (const call of server.calls) {
      expect(call.headers['x-session-token']).toBe(SESSION);
      expect(call.headers.cookie).toBeUndefined();
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
      expect(String(call.headers.traceparent)).toMatch(/^00-4bf92f3577b34da6a3ce929d0e0e4736-[0-9a-f]{16}-01$/);
    }
  });

  it('give the problem of a refusal, and "unavailable" when the backend does not answer, logging no token', async () => {
    await useBackend({ 'GET /api/v1/me': problem(401, 'session.required') });
    const output = captureOutput();
    const refused = await accounts.currentAccount(SESSION);
    expect(refused).toMatchObject({ ok: false, status: 401, problem: { code: 'session.required' } });
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    expect(await accounts.currentAccount(SESSION)).toEqual({ ok: false, status: 503, problem: accounts.UNAVAILABLE });
    const lines = output.lines();
    expect(lines.map((line) => line.event)).toEqual(['session.me.refused', 'session.me.backend_unreachable']);
    expect(JSON.stringify(lines)).not.toContain(SESSION);
  });
});

describe('"Continuar com Google" (POST /sign-in/google)', () => {
  it('keeps the attempt token in its cookie and sends the browser to the authorization URL with a 303', async () => {
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?state=s';
    await useBackend({ 'POST /api/v1/sign-in/google': { status: 200, body: { attemptToken: ATTEMPT, authorizationUrl: url, expiresInSeconds: 600 } } });
    const response = await start();
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(url);
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(new RegExp(`^__Host-gmshield-sign-in=${ATTEMPT}; Path=/; (Expires=[^;]+; )?Max-Age=600; Secure; HttpOnly; SameSite=lax$`, 'i')),
    ]);
  });

  it("in test mode, the stand-in's callback path; anywhere else is refused, and a backend failure is shown", async () => {
    await useBackend({ 'POST /api/v1/sign-in/google': { status: 200, body: { attemptToken: ATTEMPT, authorizationUrl: '/auth/google/callback?state=s&code=c', expiresInSeconds: 600 } } });
    expect((await start()).headers.get('location')).toBe('/auth/google/callback?state=s&code=c');
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/google': { status: 200, body: { attemptToken: ATTEMPT, authorizationUrl: 'https://evil.example/', expiresInSeconds: 600 } } });
    const evil = await start();
    expect(evil.headers.get('location')).toBe('/sign-in?signIn=server.unexpected');
    expect(evil.headers.getSetCookie()).toEqual([]);
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/google': problem(503, 'server.unavailable') });
    expect((await start()).headers.get('location')).toBe('/sign-in?signIn=server.unavailable');
  });
});

describe('a Google sign-in refused for the request rate (Story 9.4)', () => {
  const refused = problem(429, 'limit.request_rate', { retryAfterSeconds: 7 });

  it('the start and the callback both go back to the sign-in screen with the wait', async () => {
    await useBackend({ 'POST /api/v1/sign-in/google': refused, 'POST /api/v1/sign-in/google/callback': refused });
    captureOutput();
    const back = await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', { headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}` } }));
    for (const response of [await start(), back]) {
      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('/sign-in?signIn=limit.request_rate&wait=7');
    }
  });
});

describe('Google redirect (GET /auth/google/callback)', () => {
  function relay(query: string, cookie: string | null = ATTEMPT) {
    const headers: Record<string, string> = cookie === null ? {} : { cookie: `__Host-gmshield-sign-in=${cookie}` };
    return callback(new NextRequest(`http://localhost:3000/auth/google/callback${query}`, { headers }));
  }

  function setCookies(response: Response): string[] {
    return response.headers.getSetCookie();
  }

  it('a known account: the session cookie, the attempt cookie cleared, and /questions', async () => {
    const server = await useBackend({
      'POST /api/v1/sign-in/google/callback': {
        status: 200,
        body: { outcome: 'signed_in', session: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } },
      },
    });
    const response = await relay('?state=the-state&code=the-code');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/questions');
    const cookies = setCookies(response);
    const session = /^__Host-gmshield-session=([^;]+)\.(\d+); Path=\/; (Expires=[^;]+; )?Max-Age=604800; Secure; HttpOnly; SameSite=lax$/i.exec(
      cookies.find((c) => c.startsWith('__Host-gmshield-session=')) ?? '',
    );
    expect(session?.[1]).toBe(SESSION);
    expect(Math.abs(Number(session?.[2]) - (Math.floor(Date.now() / 1000) + 900))).toBeLessThanOrEqual(2);
    expect(cookies.find((c) => c.startsWith('__Host-gmshield-sign-in='))).toMatch(/^__Host-gmshield-sign-in=; Path=\/; (Expires=[^;]+; )?Max-Age=0; Secure; HttpOnly; SameSite=lax$/i);
    // No language cookie and no Accept-Language: the default language goes along.
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ attemptToken: ATTEMPT, state: 'the-state', code: 'the-code', language: 'pt-BR' });
  });

  it("sends the visitor's preference language, for the notice of a linked password account (Story 8.2 part B)", async () => {
    const outcome = { status: 200, body: { outcome: 'username_required' } };
    const server = await useBackend({ 'POST /api/v1/sign-in/google/callback': outcome });
    await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}; __Host-gmshield-lang=en` },
    }));
    await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}`, 'accept-language': 'en-US,en;q=0.9' },
    }));
    // The stored choice wins over the browser's language.
    await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}; __Host-gmshield-lang=pt-BR`, 'accept-language': 'en' },
    }));
    expect(server.calls.map((call) => JSON.parse(call.body).language)).toEqual(['en', 'en', 'pt-BR']);
  });

  it('a first sign-in: on to the username step, keeping the attempt', async () => {
    await useBackend({ 'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'username_required' } } });
    const response = await relay('?state=s&code=c');
    expect(response.headers.get('location')).toBe('/sign-in/username');
    expect(setCookies(response)).toEqual([]);
  });

  it('no attempt cookie: the sign-in screen says it expired, and the backend is not asked', async () => {
    const server = await useBackend({});
    for (const cookie of [null, 'not a token']) {
      const response = await relay('?state=s&code=c', cookie);
      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('/sign-in?signIn=request.sign_in_expired');
    }
    expect(server.calls).toEqual([]);
  });

  it("Google's error or a refusal: the sign-in screen with the backend's code, the attempt cleared", async () => {
    const server = await useBackend({ 'POST /api/v1/sign-in/google/callback': problem(400, 'request.sign_in_refused') });
    const response = await relay('?state=s&error=access_denied');
    expect(response.headers.get('location')).toBe('/sign-in?signIn=request.sign_in_refused');
    expect(setCookies(response)[0]).toMatch(/^__Host-gmshield-sign-in=; Path=\/; (Expires=[^;]+; )?Max-Age=0; Secure/);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ attemptToken: ATTEMPT, state: 's', error: 'access_denied', language: 'pt-BR' });
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/google/callback': problem(400, 'request.sign_in_expired') });
    expect((await relay('?state=s&code=c')).headers.get('location')).toBe('/sign-in?signIn=request.sign_in_expired');
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/google/callback': problem(500, 'integrity.failed') });
    expect((await relay('?state=s&code=c')).headers.get('location')).toBe('/sign-in?signIn=integrity.failed');
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/google/callback': problem(400, 'request.something_new') });
    expect((await relay('?state=s&code=c')).headers.get('location')).toBe('/sign-in?signIn=server.unexpected');
  });
});

describe('the callback relay waits for the backend', () => {
  it('gives the callback 16 s, enough for the backend to wait 15 s on Google', async () => {
    expect(accounts.GOOGLE_CALLBACK_TIMEOUT_MS).toBe(16_000);
    // Slower than every other call's 2 s limit: only the callback still gets its answer.
    await useBackend({
      'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'username_required' }, delayMs: 2500 },
      'GET /api/v1/me': { status: 200, body: { username: 'x' }, delayMs: 2500 },
    });
    expect(await accounts.finishGoogleSignIn({ attemptToken: ATTEMPT, state: 's', code: 'c', language: 'pt-BR' })).toEqual({
      ok: true,
      data: { outcome: 'username_required' },
    });
    captureOutput();
    expect(await accounts.currentAccount(SESSION)).toMatchObject({ ok: false, status: 503 });
  }, 10_000);
});

describe('the username step (completeSignInAction)', () => {
  function form(username: string, terms: boolean): FormData {
    const data = new FormData();
    data.set('username', username);
    data.set('termsVersion', TERMS_VERSION);
    if (terms) {
      data.set('terms', 'accepted');
    }
    return data;
  }

  it('creates the account: the session cookie, the attempt cookie cleared, and /questions', async () => {
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT };
    const server = await useBackend({
      'POST /api/v1/sign-in/complete': { status: 200, body: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } },
    });
    expect(await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, form('  Mestre_Ana ', true)))).toBe('/questions');
    // Story 1.11: the interface's language names the account's first system and campaign (pt-BR without a cookie).
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ attemptToken: ATTEMPT, username: 'Mestre_Ana', termsAccepted: true, termsVersion: TERMS_VERSION, language: 'pt-BR' });
    expect(setCalls).toEqual([
      { name: '__Host-gmshield-session', value: expect.stringMatching(SESSION_VALUE), options: { ...COOKIE, maxAge: 604800 } },
      { name: '__Host-gmshield-sign-in', value: '', options: EXPIRED },
      { name: '__Host-gmshield-return', value: '', options: EXPIRED },
    ]);
  });

  it('sends the language of the language cookie (Story 1.11)', async () => {
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT, '__Host-gmshield-lang': 'en' };
    const server = await useBackend({
      'POST /api/v1/sign-in/complete': { status: 200, body: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } },
    });
    expect(await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, form('Mestre_Ana', true)))).toBe('/questions');
    expect(JSON.parse(server.calls[0]!.body)).toMatchObject({ language: 'en' });
  });

  it('clears the return cookie after sign-in even when it leads nowhere else (an unsafe or plain path)', async () => {
    await useBackend({
      'POST /api/v1/sign-in/complete': { status: 200, body: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } },
    });
    for (const stored of ['/', '/?utm=x', '//evil.example/x']) {
      cookieJar = { '__Host-gmshield-sign-in': ATTEMPT, '__Host-gmshield-return': stored };
      setCalls.length = 0;
      expect(await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, form('Mestre_Ana', true))), stored).toBe('/questions');
      expect(setCalls.find((call) => call.name === '__Host-gmshield-return'), stored).toEqual({ name: '__Host-gmshield-return', value: '', options: EXPIRED });
    }
  });

  it('a taken or invalid username, or unticked terms: the form again with the message under its field', async () => {
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT };
    await useBackend({ 'POST /api/v1/sign-in/complete': problem(409, 'request.username_taken') });
    expect(await completeSignInAction(INITIAL_USERNAME_FORM, form('mestre', true))).toEqual({
      username: 'mestre',
      termsAccepted: true,
      termsVersion: TERMS_VERSION,
      error: 'Este nome de usuário já está em uso.',
      field: 'username',
    });
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/complete': problem(400, 'request.username_invalid', { min: 3, max: 24 }) });
    expect((await completeSignInAction(INITIAL_USERNAME_FORM, form('ab', true))).error).toBe(
      'Use de 3 a 24 caracteres: letras de a a z, maiúsculas ou minúsculas, números, "_", "." e "-".',
    );
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/complete': problem(400, 'request.terms_required') });
    expect(await completeSignInAction(INITIAL_USERNAME_FORM, form('mestre', false))).toMatchObject({ field: 'terms', termsAccepted: false });
    expect(setCalls).toEqual([]);
  });

  it('terms that changed since the form was opened: under the box, unticked, the username kept, the current version next (Story 10.2)', async () => {
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT };
    const server = await useBackend({ 'POST /api/v1/sign-in/complete': problem(409, 'request.terms_outdated') });
    const old = form('mestre', true);
    old.set('termsVersion', '2026-11-16-draft');
    expect(await completeSignInAction(INITIAL_USERNAME_FORM, old)).toEqual({
      username: 'mestre',
      termsAccepted: false,
      termsVersion: TERMS_VERSION,
      error: 'Os termos de uso e o aviso de privacidade mudaram. Leia de novo e aceite a versão atual.',
      field: 'terms',
    });
    expect(JSON.parse(server.calls[0]!.body)).toMatchObject({ termsVersion: '2026-11-16-draft' });
    // A form with no version at all names none, which the backend refuses: never the current one in its place.
    const bare = new FormData();
    bare.set('username', 'mestre');
    bare.set('terms', 'accepted');
    await completeSignInAction(INITIAL_USERNAME_FORM, bare);
    expect(JSON.parse(server.calls[1]!.body)).toMatchObject({ termsVersion: '' });
    expect(setCalls).toEqual([]);
  });

  it('an attempt that is over, or no attempt cookie: back to the sign-in screen', async () => {
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT };
    await useBackend({ 'POST /api/v1/sign-in/complete': problem(400, 'request.sign_in_expired') });
    expect(await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, form('mestre', true)))).toBe('/sign-in?signIn=request.sign_in_expired');
    expect(setCalls).toEqual([{ name: '__Host-gmshield-sign-in', value: '', options: EXPIRED }]);
    cookieJar = {};
    expect(await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, form('mestre', true)))).toBe('/sign-in?signIn=request.sign_in_expired');
  });
});

describe('"Sair" (signOutAction)', () => {
  it('ends the session at the backend, clears the cookie and goes to the sign-in screen', async () => {
    cookieJar = { '__Host-gmshield-session': SESSION };
    const server = await useBackend({ 'DELETE /api/v1/session': { status: 204 } });
    expect(await redirectOf(() => signOutAction())).toBe('/sign-in');
    expect(server.calls.map((call) => [call.method, call.url, call.headers['x-session-token']])).toEqual([['DELETE', '/api/v1/session', SESSION]]);
    expect(setCalls).toEqual([{ name: '__Host-gmshield-session', value: '', options: EXPIRED }]);
  });

  const refused = problem(429, 'limit.request_rate', { retryAfterSeconds: 1 });

  it.each([
    ['answered', { status: 204 }],
    ['refused again', refused],
  ])('refused for the request rate, waits as told and is sent once more; then %s, it goes on (Story 9.4)', async (_then, again) => {
    cookieJar = { '__Host-gmshield-session': SESSION };
    const routes: Record<string, { status: number; body?: unknown }> = { 'DELETE /api/v1/session': refused };
    const server = await useBackend(routes);
    captureOutput();
    setTimeout(() => (routes['DELETE /api/v1/session'] = again), 400);
    const started = Date.now();
    expect(await redirectOf(() => signOutAction())).toBe('/sign-in');
    expect(Date.now() - started).toBeGreaterThanOrEqual(990);
    expect(server.calls.map((call) => call.headers['x-session-token'])).toEqual([SESSION, SESSION]);
    expect(setCalls).toEqual([{ name: '__Host-gmshield-session', value: '', options: EXPIRED }]);
  });

  it('clears the cookie even when the backend does not answer', async () => {
    cookieJar = { '__Host-gmshield-session': SESSION };
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
    const output = captureOutput();
    expect(await redirectOf(() => signOutAction())).toBe('/sign-in');
    expect(setCalls).toEqual([{ name: '__Host-gmshield-session', value: '', options: EXPIRED }]);
    expect(JSON.stringify(output.lines())).not.toContain(SESSION);
  });
});

describe('the sign-in screen (/sign-in) and the username page', () => {
  it('signed in: /sign-in sends the visitor on to the shell (/questions), with the session sent as X-Session-Token', async () => {
    const server = await useBackend({ 'GET /api/v1/me': { status: 200, body: { username: 'Mestre_Ana' } } });
    cookieJar = { '__Host-gmshield-session': SESSION };
    expect(await redirectOf(() => SignInPage())).toBe('/questions');
    expect(server.calls[0]?.headers['x-session-token']).toBe(SESSION);
  });

  it('an ended session: through GET /sign-in/ended, which clears the stale cookie, to "Sua sessão terminou." once', async () => {
    await useBackend({ 'GET /api/v1/me': problem(401, 'session.required') });
    cookieJar = { '__Host-gmshield-session': SESSION };
    expect(await redirectOf(() => SignInPage())).toBe('/sign-in/ended?next=%2F');

    const response = ended(new NextRequest('http://localhost:3000/sign-in/ended?next=%2F'));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/sign-in?signIn=session.required');
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^__Host-gmshield-session=; Path=\/; (Expires=[^;]+; )?Max-Age=0; Secure; HttpOnly; SameSite=lax$/i),
      expect.stringMatching(/^__Host-gmshield-return=; Path=\/; (Expires=[^;]+; )?Max-Age=0; Secure; HttpOnly; SameSite=lax$/i),
    ]);
    // Back on /sign-in without the cookie: the sign-in screen with the message, and no backend call.
    cookieJar = {};
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'session.required' }) }));
    expect(html).toContain('Sua sessão terminou.');
    expect(html).toContain('Continuar com Google');
  });

  it('any other failure of /api/v1/me: the sign-in screen saying what happened, the cookie kept', async () => {
    await useBackend({ 'GET /api/v1/me': problem(500, 'integrity.failed') });
    cookieJar = { '__Host-gmshield-session': SESSION };
    const html = renderToStaticMarkup(await SignInPage());
    expect(html).toContain('Estes dados não passaram na verificação de integridade');
    expect(setCalls).toEqual([]);
  });

  it('signed out: the sign-in screen, which asks the backend only whether password sign-up is open (Story 8.1)', async () => {
    const server = await useBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: false } } });
    const html = renderToStaticMarkup(await SignInPage());
    expect(html).toContain('Continuar com Google');
    expect(html).not.toContain('href="/sign-up"');
    expect(server.calls.map((call) => `${call.method} ${call.url}`)).toEqual(['GET /api/v1/sign-up']);
    expect(server.calls[0]?.headers['x-session-token']).toBeUndefined();
  });

  it('the username step needs the attempt cookie', async () => {
    expect(await redirectOf(() => UsernamePage())).toBe('/sign-in?signIn=request.sign_in_expired');
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT };
    const html = renderToStaticMarkup(await UsernamePage());
    expect(html).toContain('Escolha um nome de usuário');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('Criar conta');
  });
});

describe('sessions that rotate and end (Story 1.10)', () => {
  const RETURN_SET = /^__Host-gmshield-return=([^;]*); Path=\/; (Expires=[^;]+; )?Max-Age=3600; Secure; HttpOnly; SameSite=lax$/i;
  const GRANT = { status: 200, body: { sessionToken: RENEWED, expiresInSeconds: 500_000, renewAfterSeconds: 900 } };

  it('reads the session cookie: <token>.<renew-after>, a bare token of Story 1.9 (due at once), or nothing', () => {
    expect(cookiesModule.sessionFrom(`${SESSION}.1800000000`)).toEqual({ token: SESSION, renewAfter: 1_800_000_000 });
    expect(cookiesModule.sessionFrom(SESSION)).toEqual({ token: SESSION, renewAfter: null });
    for (const bad of [`${SESSION}.`, `${SESSION}.x`, `${SESSION}.-1`, `${SESSION}.1.2`, 'short.1', `.${'1'.repeat(10)}`, `${SESSION}.${'9'.repeat(13)}`, '', null, undefined]) {
      expect(cookiesModule.sessionFrom(bad), String(bad)).toBeNull();
    }
    expect(cookiesModule.due({ token: SESSION, renewAfter: null }, 100)).toBe(true);
    expect(cookiesModule.due({ token: SESSION, renewAfter: 100 }, 99)).toBe(false);
    expect(cookiesModule.due({ token: SESSION, renewAfter: 100 }, 100)).toBe(true);
  });

  it('writes the session cookie of a grant: renew-after from now, living what is left of the session', () => {
    expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 3600, renewAfterSeconds: 900 }, 1000)).toEqual({
      value: `${SESSION}.1900`,
      options: { ...COOKIE, maxAge: 3600 },
    });
    // An odd renew-after makes the token due at once; an odd lifetime falls back to 7 days.
    for (const odd of [undefined, -1, 1.5, '900']) {
      expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 3600, renewAfterSeconds: odd }, 1000).value, String(odd)).toBe(`${SESSION}.1000`);
    }
    // A renew-after beyond the cookie's life (the last window) is clamped to it, never due at once.
    expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 600, renewAfterSeconds: 900 }, 1000)).toEqual({
      value: `${SESSION}.1600`,
      options: { ...COOKIE, maxAge: 600 },
    });
    expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 0, renewAfterSeconds: 900 }, 0).options.maxAge).toBe(604800);
  });

  it('lets the backend set a session longer than its 7-day default, up to the browsers\' 400-day cap', () => {
    // GMSHIELD_SESSION_ABSOLUTE_TIMEOUT=30d on the backend: the cookie lives the 30 days it grants.
    expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 2_592_000, renewAfterSeconds: 900 }, 0).options.maxAge).toBe(2_592_000);
    expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 34_560_000, renewAfterSeconds: 900 }, 0).options.maxAge).toBe(34_560_000);
    // Beyond what a browser keeps, the lifetime is out of range and falls back to 7 days.
    expect(cookiesModule.sessionCookieFor({ sessionToken: SESSION, expiresInSeconds: 34_560_001, renewAfterSeconds: 900 }, 0).options.maxAge).toBe(604800);
  });

  it('returns only to a path of this site, never to sign-in, sign-up, a confirmation link, Google, the API or the renewal route', () => {
    for (const good of ['/', '/campaigns/1?tab=notes', '/terms', '/sign-input', '/sign-upper', '/confirmed']) {
      expect(cookiesModule.safeReturnPath(good), good).toBe(good);
    }
    for (const bad of ['//evil.example/x', '/\\evil.example', '\\\\evil.example', 'https://evil.example/', 'javascript:alert(1)', 'campaigns',
      '/sign-in', '/sign-in/ended?next=/x', '/auth/google/callback', '/api/health', '/api', '/session/renew?next=/', '/a/../sign-in',
      '/%2e%2e/api/health', '/%73ign-in/ended', '/%53IGN-IN', '/%61uth/google/callback', '/%61pi/health',
      '/session%2Frenew', '/sign-up', '/sign-up/sent', '/confirm?token=x', '/%73ign-up', '/%E0%A4%A', '/x\u0000y', '/x\ny', `/${'a'.repeat(2048)}`, 42, null, undefined]) {
      expect(cookiesModule.safeReturnPath(bad), String(bad)).toBe('/');
    }
  });

  it('renews through the backend: the token in X-Session-Token, the service credential in Authorization', async () => {
    const server = await useBackend({ 'POST /api/v1/session/renewal': GRANT });
    expect(await accounts.renewSession(SESSION)).toEqual({ ok: true, data: GRANT.body });
    const [call] = server.calls;
    expect([call!.method, call!.url]).toEqual(['POST', '/api/v1/session/renewal']);
    expect(call!.headers['x-session-token']).toBe(SESSION);
    expect(call!.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
  });

  it('a risen seal version: /sign-in goes to /session/renew, then /questions; the renewal sets the new cookie and goes back to its next', async () => {
    const server = await useBackend({
      'GET /api/v1/me': problem(401, 'session.renewal_required'),
      'POST /api/v1/session/renewal': GRANT,
    });
    cookieJar = { '__Host-gmshield-session': `${SESSION}.1` };
    expect(await redirectOf(() => SignInPage())).toBe('/session/renew?next=%2Fquestions');

    const response = await renewRoute(new NextRequest('http://localhost:3000/session/renew?next=%2F', { headers: { cookie: `__Host-gmshield-session=${SESSION}.1` } }));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/');
    expect(response.headers.getSetCookie()[0]).toMatch(new RegExp(`^__Host-gmshield-session=${RENEWED}\\.\\d+; Path=/; (Expires=[^;]+; )?Max-Age=500000; Secure; HttpOnly; SameSite=lax$`, 'i'));
    expect(server.calls.at(-1)!.headers['x-session-token']).toBe(SESSION);
  });

  it('/session/renew without a session, or when the renewal fails, ends at /sign-in/ended keeping a safe next', async () => {
    await useBackend({ 'POST /api/v1/session/renewal': problem(409, 'session.already_renewed') });
    const raced = await renewRoute(new NextRequest('http://localhost:3000/session/renew?next=%2Fcampaigns%2F1', { headers: { cookie: `__Host-gmshield-session=${SESSION}.1` } }));
    expect(raced.headers.get('location')).toBe('/sign-in/ended?next=%2Fcampaigns%2F1');
    expect(raced.headers.getSetCookie()).toEqual([]);
    const none = await renewRoute(new NextRequest('http://localhost:3000/session/renew?next=https%3A%2F%2Fevil.example'));
    expect(none.headers.get('location')).toBe('/sign-in/ended?next=%2F');
  });

  it('POST /session/renew, for a call the browser makes itself: 204 with the new cookie', async () => {
    const server = await useBackend({ 'POST /api/v1/session/renewal': GRANT });
    const response = await renewCall(new NextRequest('http://localhost:3000/session/renew', { method: 'POST', headers: { cookie: `__Host-gmshield-session=${SESSION}.1` } }));
    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.getSetCookie()[0]).toMatch(new RegExp(`^__Host-gmshield-session=${RENEWED}\\.\\d+; `));
    expect(server.calls.at(-1)!.headers['x-session-token']).toBe(SESSION);
  });

  it('POST /session/renew without a session, or when the renewal fails: 401 session.ended and no cookie', async () => {
    await useBackend({ 'POST /api/v1/session/renewal': problem(409, 'session.already_renewed') });
    const raced = await renewCall(new NextRequest('http://localhost:3000/session/renew', { method: 'POST', headers: { cookie: `__Host-gmshield-session=${SESSION}.1` } }));
    const none = await renewCall(new NextRequest('http://localhost:3000/session/renew', { method: 'POST' }));
    for (const response of [raced, none]) {
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ category: 'session', code: 'session.ended', status: 401 });
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  it('an ended session on /x?y: "Sua sessão terminou.", then signing in again lands on /x?y and forgets it', async () => {
    const ending = ended(new NextRequest('http://localhost:3000/sign-in/ended?next=%2Fcampaigns%2F1%3Ftab%3Dnotes'));
    expect(ending.headers.get('location')).toBe('/sign-in?signIn=session.required');
    const stored = ending.headers.getSetCookie().map((cookie) => RETURN_SET.exec(cookie)?.[1]).find((value) => value !== undefined);
    expect(decodeURIComponent(stored ?? '')).toBe('/campaigns/1?tab=notes');

    // A returning account through Google's redirect.
    await useBackend({
      'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'signed_in', session: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } } },
    });
    const back = await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}; __Host-gmshield-return=${stored}` },
    }));
    expect(back.headers.get('location')).toBe('/campaigns/1?tab=notes');
    expect(back.headers.getSetCookie().find((c) => c.startsWith('__Host-gmshield-return='))).toMatch(/Max-Age=0/);

    // A first sign-in through the username step.
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/complete': { status: 200, body: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } } });
    cookieJar = { '__Host-gmshield-sign-in': ATTEMPT, '__Host-gmshield-return': '/campaigns/1?tab=notes' };
    const data = new FormData();
    data.set('username', 'Mestre_Ana');
    data.set('terms', 'accepted');
    expect(await redirectOf(() => completeSignInAction(INITIAL_USERNAME_FORM, data))).toBe('/campaigns/1?tab=notes');
    expect(setCalls.map((call) => [call.name, call.value === '' ? 'cleared' : 'set'])).toEqual([
      ['__Host-gmshield-session', 'set'],
      ['__Host-gmshield-sign-in', 'cleared'],
      ['__Host-gmshield-return', 'cleared'],
    ]);
  });

  it('an unsafe next or return cookie lands on /questions', async () => {
    const ending = ended(new NextRequest('http://localhost:3000/sign-in/ended?next=%2F%2Fevil.example'));
    expect(ending.headers.getSetCookie().find((c) => c.startsWith('__Host-gmshield-return='))).toMatch(/Max-Age=0/);
    await useBackend({
      'POST /api/v1/sign-in/google/callback': { status: 200, body: { outcome: 'signed_in', session: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } } },
    });
    const back = await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}; __Host-gmshield-return=${encodeURIComponent('https://evil.example/')}` },
    }));
    expect(back.headers.get('location')).toBe('/questions');
  });
});

describe('password sign-in on /sign-in (Story 8.2)', () => {
  /** A low-entropy phrase, so Gitleaks reads no secret. */
  const PHRASE = ' aaaa bbbb cccc ';
  const OLD_SESSION = 'oldSessionTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
  const PENDING = 'pendingSignUpEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';
  const SIGNED_IN = {
    status: 200,
    body: { outcome: 'signed_in', session: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } },
  };
  const OPEN = { 'GET /api/v1/sign-up': { status: 200, body: { open: true } } };

  function signInForm(login: string | null, password: string | null = PHRASE): FormData {
    const data = new FormData();
    if (login !== null) {
      data.set('login', login);
    }
    if (password !== null) {
      data.set('password', password);
    }
    return data;
  }

  it('while sign-up is open: the login, the password and "Entrar" the one solid pill, then Google outlined below', async () => {
    await useBackend(OPEN);
    for (const [language, submit, google] of [
      ['pt-BR', 'Entrar', 'Continuar com Google'],
      ['en', 'Sign in', 'Continue with Google'],
    ] as const) {
      cookieJar = { '__Host-gmshield-lang': language };
      const html = renderToStaticMarkup(await SignInPage());
      expect(html).toContain('name="login"');
      expect(html).toMatch(/<input[^>]*autoComplete="username"[^>]*name="login"/);
      expect(html).toMatch(/<input[^>]*type="password"[^>]*autoComplete="current-password"[^>]*name="password"/);
      expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`data-variant="solid"[^>]*>(<[^>]+>)*${submit}<`));
      expect(html).toMatch(new RegExp(`data-variant="default"[^>]*>(<[^>]+>)*${google}<`));
      // The password form comes first, Google below it, and the way to /sign-up last.
      expect(html.indexOf('name="login"')).toBeLessThan(html.indexOf('action="/sign-in/google"'));
      expect(html.indexOf('action="/sign-in/google"')).toBeLessThan(html.indexOf('href="/sign-up"'));
      // No field is cut by a maxLength.
      expect(html).not.toContain('maxLength');
      expect(html).not.toContain('maxlength');
    }
  });

  it('while sign-up is closed: no password form, and Google is the one solid pill', async () => {
    await useBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: false } } });
    const html = renderToStaticMarkup(await SignInPage());
    expect(html).not.toContain('name="login"');
    expect(html).not.toContain('name="password"');
    expect(html).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Continuar com Google</);
  });

  it('signed in: the login trimmed, the password as typed; the earlier session ended, the cookie set, the layout revalidated, /questions', async () => {
    const server = await useBackend({ 'POST /api/v1/sign-in/password': SIGNED_IN, 'DELETE /api/v1/session': { status: 204 } });
    cookieJar = { '__Host-gmshield-session': `${OLD_SESSION}.1`, '__Host-gmshield-lang': 'en', '__Host-gmshield-pending': PENDING };
    const output = captureOutput();

    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('  MESTRE@Example.TEST  ')))).toBe('/questions');

    const signIn = server.calls.find((call) => call.url === '/api/v1/sign-in/password');
    expect(JSON.parse(signIn!.body)).toEqual({ login: 'MESTRE@Example.TEST', password: PHRASE, language: 'en' });
    expect(signIn!.headers['content-type']).toContain('application/json');
    const ended = server.calls.find((call) => call.method === 'DELETE');
    expect(ended?.headers['x-session-token']).toBe(OLD_SESSION);
    expect(server.calls.indexOf(signIn!)).toBeLessThan(server.calls.indexOf(ended!));
    expect(setCalls.map((call) => call.name)).toEqual(['__Host-gmshield-session', '__Host-gmshield-pending']);
    expect(setCalls[0]!.value).toMatch(SESSION_VALUE);
    expect(setCalls[0]!.options).toEqual({ ...COOKIE, maxAge: 604800 });
    // A pending sign-up's cookie goes, as after a confirmation.
    expect(setCalls[1]).toEqual({ name: '__Host-gmshield-pending', value: '', options: EXPIRED });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(output.raw()).not.toContain('MESTRE');
    expect(output.raw()).not.toContain('aaaa');
  });

  it('a session that ended on /campaigns: signing in with a password returns there, and forgets it', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': SIGNED_IN });
    cookieJar = { '__Host-gmshield-return': '/campaigns' };
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe('/campaigns');
    expect(setCalls.map((call) => [call.name, call.value === '' ? 'cleared' : 'set'])).toEqual([
      ['__Host-gmshield-session', 'set'],
      ['__Host-gmshield-return', 'cleared'],
      ['__Host-gmshield-pending', 'cleared'],
    ]);
    // An unsafe return path lands on /questions.
    setCalls = [];
    cookieJar = { '__Host-gmshield-return': '//evil.example' };
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe('/questions');
  });

  it('a wrong login or password: the one message above the form, the login kept, no cookie', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': problem(400, 'request.credentials_wrong') });
    cookieJar = { '__Host-gmshield-session': `${OLD_SESSION}.1` };
    const state = await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm(' mestre_ana '));
    expect(state).toEqual({ login: 'mestre_ana', error: 'Nome de usuário, e-mail ou senha incorretos.' });
    expect(setCalls).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
    // Without fields, the same: nothing typed is sent as anything but empty text.
    expect((await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm(null, null))).login).toBe('');
  });

  it('the backend unavailable: its message above the form, the login kept', async () => {
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
    captureOutput();
    const state = await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana'));
    expect(state.login).toBe('mestre_ana');
    expect(state.error).toBe('O serviço está indisponível agora. Tente de novo em instantes.');
  });

  it('the right password of an unconfirmed account: its pending kept for "Enviar de novo", and /sign-up/sent', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': { status: 200, body: { outcome: 'unconfirmed', pending: PENDING } } });
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe('/sign-up/sent');
    expect(setCalls).toEqual([{ name: '__Host-gmshield-pending', value: PENDING, options: { ...COOKIE, maxAge: 3600 } }]);
    // A pending that cannot be one clears any earlier one rather than keep it.
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/password': { status: 200, body: { outcome: 'unconfirmed', pending: 'x' } } });
    setCalls = [];
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe('/sign-up/sent');
    expect(setCalls).toEqual([{ name: '__Host-gmshield-pending', value: '', options: EXPIRED }]);
  });

  it('a blocked account, after a password or Google: /sign-in says so with a mailto link to the contact address', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': problem(403, 'request.account_blocked'), ...OPEN });
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe(
      '/sign-in?signIn=request.account_blocked',
    );
    expect(setCalls).toEqual([]);
    expect(signInNoticeFrom('request.account_blocked')).toBe('request.account_blocked');
    let html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.account_blocked' }) }));
    expect(html).toContain('Esta conta está bloqueada.');
    expect(html).toContain('href="mailto:resenhasecretarpg@gmail.com"');
    expect(html).toContain('Fale conosco: resenhasecretarpg@gmail.com');
    // The address is a setting; in English as well.
    vi.stubEnv('GMSHIELD_CONTACT_EMAIL', 'suporte@gmshield.example');
    cookieJar = { '__Host-gmshield-lang': 'en' };
    html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.account_blocked' }) }));
    expect(html).toContain('This account is blocked.');
    expect(html).toContain('href="mailto:suporte@gmshield.example"');
    // Another notice has no contact link.
    html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.sign_in_expired' }) }));
    expect(html).not.toContain('mailto:');

    // Google's relay sends a blocked account to the same notice.
    await backend?.close();
    await useBackend({ 'POST /api/v1/sign-in/google/callback': problem(403, 'request.account_blocked') });
    const response = await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}` },
    }));
    expect(response.headers.get('location')).toBe('/sign-in?signIn=request.account_blocked');
  });

  it('a block with an end, after a password or Google: /sign-in says until when, in both languages; anything but an instant is dropped', async () => {
    const until = '2026-12-04T12:30:00.123456Z';
    const address = `/sign-in?signIn=request.account_blocked&until=${encodeURIComponent(until)}`;
    const blocked = problem(403, 'request.account_blocked');
    const refused = { ...blocked, body: { ...blocked.body, params: { until } } };
    await useBackend({ 'POST /api/v1/sign-in/password': refused, 'POST /api/v1/sign-in/google/callback': refused, ...OPEN });
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe(address);
    const response = await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}` },
    }));
    expect(response.headers.get('location')).toBe(address);
    const page = async (value: string | string[]) =>
      renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.account_blocked', until: value }) }));
    let html = await page(until);
    expect(html).toContain('Esta conta está bloqueada até 4 de dez., 12:30 UTC.');
    expect(html).toContain('href="mailto:resenhasecretarpg@gmail.com"');
    for (const wrong of ['amanhã', '2026-12-04', '2026-13-45T00:00:00Z', '<b>', [until, until]]) {
      html = await page(wrong);
      expect(html).toContain('Esta conta está bloqueada.');
    }
    cookieJar = { '__Host-gmshield-lang': 'en' };
    expect(await page(until)).toMatch(/This account is blocked until Dec 4, 12:30.PM UTC\./);
    // No other notice says it.
    html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.sign_in_expired', until }) }));
    expect(html).not.toContain('12:30');
  });

  it('Google at an address a password account uses, which Google does not host: /sign-in says so (Story 8.2 part B)', async () => {
    await useBackend({ 'POST /api/v1/sign-in/google/callback': problem(409, 'request.address_in_use') });
    const response = await callback(new NextRequest('http://localhost:3000/auth/google/callback?state=s&code=c', {
      headers: { cookie: `__Host-gmshield-sign-in=${ATTEMPT}` },
    }));
    expect(response.headers.get('location')).toBe('/sign-in?signIn=request.address_in_use');
    expect(response.headers.getSetCookie()[0]).toMatch(/^__Host-gmshield-sign-in=; Path=\/; (Expires=[^;]+; )?Max-Age=0; Secure/);
    expect(signInNoticeFrom('request.address_in_use')).toBe('request.address_in_use');
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.address_in_use' }) }));
    expect(html).toContain('Já existe uma conta com este endereço. Entre com a senha dela. Se não lembrar dela, ou se não foi você que criou a conta, cadastre-se de novo com este endereço.');
    expect(html).not.toContain('mailto:');
  });

  it('a closed sign-up sends the form back to /sign-in, which then has none and says why', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': problem(404, 'request.sign_up_closed') });
    // Modernization pass (2026-12-10): the screen comes back with the reason, not with nothing.
    expect(await redirectOf(() => passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, signInForm('mestre_ana')))).toBe('/sign-in?signIn=request.sign_up_closed');
    expect(signInNoticeFrom('request.sign_up_closed')).toBe('request.sign_up_closed');
    expect(setCalls).toEqual([]);
  });
});
