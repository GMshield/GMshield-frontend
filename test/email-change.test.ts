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

const accounts = await import('@/server/accounts');
const { changeEmailAction } = await import('@/app/(signed-in)/account/actions');
const { INITIAL_CHANGE_EMAIL_FORM } = await import('@/app/(signed-in)/account/form-state');
const { default: AccountPage } = await import('@/app/(signed-in)/account/page');
const { confirmEmailAction } = await import('@/app/confirm-email/actions');
const { INITIAL_CONFIRM_EMAIL_FORM } = await import('@/app/confirm-email/form-state');
const { default: ConfirmEmailPage } = await import('@/app/confirm-email/page');
const { default: SignInPage } = await import('@/app/sign-in/page');
const { safeReturnPath } = await import('@/server/session-cookies');
const { FLASH_COOKIE } = await import('@/flash-cookie');
const { renderToStaticMarkup } = await import('react-dom/server');
const { captureOutput } = await import('./support/capture');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const LINK_TOKEN = 'linkTokenFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF';
/** A low-entropy phrase, so Gitleaks reads no secret. */
const PHRASE = 'aaaa bbbb cccc';
const EMAIL = 'ana@example.test';
const NEW_EMAIL = 'ana.nova@example.test';
const CREDENTIAL = 'configured-service-credential-0123456789';
const SESSION_COOKIE = '__Host-gmshield-session';
const ACCOUNT = { username: 'mestre_ana', email: EMAIL, hasPassword: true, hasGoogle: false, tier: 'ordinary', language: null, theme: null };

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

function problem(status: number, code: string) {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params: {}, traceId: 't' } };
}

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

function mainOf(html: string): string {
  return html.slice(html.indexOf('<main'));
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

describe('the backend calls (Story 8.4 part B)', () => {
  it('send the session only with the request, the values in JSON bodies, and log no address, password or token', async () => {
    const server = await withBackend({
      'POST /api/v1/account/email': { status: 202 },
      'POST /api/v1/account/email/check': { status: 204 },
      'POST /api/v1/account/email/confirm': { status: 204 },
    });
    const output = captureOutput();
    expect(await accounts.requestEmailChange(SESSION, { email: NEW_EMAIL, currentPassword: PHRASE, language: 'en' })).toMatchObject({ ok: true });
    expect(await accounts.checkEmailChange(LINK_TOKEN)).toMatchObject({ ok: true });
    expect(await accounts.confirmEmailChange(LINK_TOKEN, 'pt-BR')).toMatchObject({ ok: true });
    expect(server.calls.map((call) => [call.method, call.url, JSON.parse(call.body)])).toEqual([
      ['POST', '/api/v1/account/email', { email: NEW_EMAIL, currentPassword: PHRASE, language: 'en' }],
      ['POST', '/api/v1/account/email/check', { token: LINK_TOKEN }],
      ['POST', '/api/v1/account/email/confirm', { token: LINK_TOKEN, language: 'pt-BR' }],
    ]);
    expect(server.calls.map((call) => call.headers['x-session-token'])).toEqual([SESSION, undefined, undefined]);
    for (const call of server.calls) {
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    }
    const logged = JSON.stringify(output.lines());
    for (const secret of [PHRASE, SESSION, LINK_TOKEN, NEW_EMAIL]) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe('"Enviar link" on /account (Story 8.4 part B)', () => {
  function request(email: string, current: string): FormData {
    return form({ email, currentPassword: current });
  }

  it('accepted: the form says a link went to the new address, nothing else changes, and no password comes back', async () => {
    signedIn({ '__Host-gmshield-lang': 'en' });
    const server = await withBackend({ 'POST /api/v1/account/email': { status: 202 } });
    const state = await changeEmailAction(INITIAL_CHANGE_EMAIL_FORM, request(`  ${NEW_EMAIL} `, ` ${PHRASE}`));
    expect(state).toEqual({ email: '', error: null, field: null, sent: true });
    // The address is trimmed; the password is sent as typed, with the interface's language.
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ email: NEW_EMAIL, currentPassword: ` ${PHRASE}`, language: 'en' });
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(setCalls).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('a refusal comes back under its field, or above the form, with the address as typed and never the password', async () => {
    signedIn();
    const cases: [ReturnType<typeof problem>, string, 'email' | 'current' | null][] = [
      [problem(400, 'request.email_invalid'), 'Informe um endereço de e-mail válido.', 'email'],
      [problem(400, 'request.email_unchanged'), 'Este já é o e-mail da conta.', 'email'],
      [problem(400, 'request.current_password_wrong'), 'A senha atual está incorreta.', 'current'],
      [problem(400, 'request.email_managed_by_google'), 'Esta conta usa o endereço da sua conta Google, que só muda por lá.', null],
      // F15: an administrator's address does not move; its own words, not those of the allowlist's block and delete.
      [
        problem(409, 'request.account_allowlisted'),
        'O e-mail de uma conta administradora não muda por aqui. Para trocá-lo, tire a conta da lista de permissão antes.',
        null,
      ],
      [problem(503, 'server.unavailable'), 'O serviço está indisponível agora. Tente de novo em instantes.', null],
    ];
    for (const [answer, text, field] of cases) {
      await withBackend({ 'POST /api/v1/account/email': answer });
      const state = await changeEmailAction(INITIAL_CHANGE_EMAIL_FORM, request('a@b', PHRASE));
      expect(state, answer.body.code).toEqual({ email: 'a@b', error: text, field, sent: false });
      expect(JSON.stringify(state)).not.toContain(PHRASE);
    }
    expect(setCalls).toEqual([]);
  });

  it('an ended session goes through /sign-in/ended, a risen seal version through /session/renew, both back to /account', async () => {
    signedIn();
    await withBackend({ 'POST /api/v1/account/email': problem(401, 'session.required') });
    expect(await redirectOf(() => changeEmailAction(INITIAL_CHANGE_EMAIL_FORM, request(NEW_EMAIL, PHRASE)))).toBe('/sign-in/ended?next=%2Faccount');
    await withBackend({ 'POST /api/v1/account/email': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => changeEmailAction(INITIAL_CHANGE_EMAIL_FORM, request(NEW_EMAIL, PHRASE)))).toBe('/session/renew?next=%2Faccount');
    cookieJar = {};
    const server = await withBackend({ 'POST /api/v1/account/email': { status: 202 } });
    expect(await redirectOf(() => changeEmailAction(INITIAL_CHANGE_EMAIL_FORM, request(NEW_EMAIL, PHRASE)))).toBe('/sign-in/ended?next=%2Faccount');
    expect(server.calls).toEqual([]);
  });
});

describe('/account and the email (Story 8.4 part B)', () => {
  it('a password account: the current address, then "Novo e-mail" and "Senha atual" with an outlined "Enviar link"', async () => {
    signedIn();
    await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT } });
    const html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain(EMAIL);
    expect(html).toContain('id="account-email"');
    expect(html).toContain('Novo e-mail');
    expect(html).toContain('O novo endereço só passa a valer quando você abrir o link que enviaremos para ele.');
    expect(html).toMatch(/type="email"[^>]*name="email"/);
    expect(html).toMatch(/autocomplete="email"/i);
    expect(html).toMatch(/data-variant="default"[^>]*>(<[^>]+>)*Enviar link</);
    // "Salvar senha" stays the one solid pill.
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
  });

  it('an account linked to Google shows its address as managed by Google, with no email form; in English too', async () => {
    signedIn();
    await withBackend({ 'GET /api/v1/account': { status: 200, body: { ...ACCOUNT, hasGoogle: true } } });
    let html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain(EMAIL);
    expect(html).toContain('Este endereço vem da sua conta Google e só muda por lá.');
    expect(html).not.toContain('name="email"');
    expect(html).not.toContain('Enviar link');
    signedIn({ '__Host-gmshield-lang': 'en' });
    html = renderToStaticMarkup(await AccountPage());
    expect(html).toContain('This address comes from your Google account and changes only there.');
  });
});

describe('/confirm-email (Story 8.4 part B)', () => {
  it('a usable link: checked without being used, then "Confirmar novo e-mail" the one solid pill', async () => {
    const server = await withBackend({ 'POST /api/v1/account/email/check': { status: 204 } });
    const html = renderToStaticMarkup(await ConfirmEmailPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(server.calls.map((call) => [call.method, call.url, JSON.parse(call.body)])).toEqual([
      ['POST', '/api/v1/account/email/check', { token: LINK_TOKEN }],
    ]);
    expect(html).toMatch(/<h1[^>]*>Confirmar novo e-mail<\/h1>/);
    expect(html).toContain(`name="token" value="${LINK_TOKEN}"`);
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(html).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Confirmar novo e-mail</);
    expect(setCalls).toEqual([]);
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const en = renderToStaticMarkup(await ConfirmEmailPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(en).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Confirm new email</);
  });

  it('a dead link: "Este link não vale mais" and "Voltar para a conta"; a malformed one never reaches the backend', async () => {
    const server = await withBackend({ 'POST /api/v1/account/email/check': problem(400, 'request.email_change_invalid') });
    for (const token of [undefined, '', 'short', `${LINK_TOKEN}x`, ['a', 'b'], LINK_TOKEN]) {
      const html = renderToStaticMarkup(await ConfirmEmailPage({ searchParams: Promise.resolve({ token }) }));
      expect(html, String(token)).toContain('Este link não vale mais');
      expect(html).toMatch(/<a[^>]*data-variant="solid"[^>]*href="\/account"[^>]*>Voltar para a conta</);
      expect(mainOf(html)).not.toContain('<form');
      expect(html).not.toContain(LINK_TOKEN);
    }
    expect(server.calls).toHaveLength(1);
  });

  it('a backend away says why, with no form', async () => {
    await withBackend({ 'POST /api/v1/account/email/check': problem(503, 'server.unavailable') });
    const html = renderToStaticMarkup(await ConfirmEmailPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(html).toContain('Não foi possível abrir este link');
    expect(html).toContain('O serviço está indisponível agora.');
    expect(mainOf(html)).not.toContain('<form');
  });

  it('confirmed in a browser signed in: the toast "E-mail alterado", the layout rendered again, and /account', async () => {
    signedIn();
    const server = await withBackend({ 'POST /api/v1/account/email/confirm': { status: 204 } });
    const output = captureOutput();
    expect(await redirectOf(() => confirmEmailAction(INITIAL_CONFIRM_EMAIL_FORM, form({ token: LINK_TOKEN })))).toBe('/account');
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ token: LINK_TOKEN, language: 'pt-BR' });
    // No session goes with it: the link alone is the proof.
    expect(server.calls[0]!.headers['x-session-token']).toBeUndefined();
    expect(setCalls.map((call) => [call.name, call.value])).toEqual([[FLASH_COOKIE, 'success.E-mail alterado.']]);
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(JSON.stringify(output.lines())).not.toContain(LINK_TOKEN);
  });

  it('confirmed in a browser signed out: /sign-in says the address changed', async () => {
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const server = await withBackend({ 'POST /api/v1/account/email/confirm': { status: 204 }, 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    expect(await redirectOf(() => confirmEmailAction(INITIAL_CONFIRM_EMAIL_FORM, form({ token: LINK_TOKEN })))).toBe('/sign-in?notice=email_changed');
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ token: LINK_TOKEN, language: 'en' });
    expect(setCalls).toEqual([]);
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ notice: 'email_changed' }) }));
    expect(html).toContain('Email changed. Sign in with the new address.');
    expect(html).toContain('data-status="success"');
    const plain = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ notice: 'anything else' }) }));
    expect(plain).not.toContain('data-status="success"');
  });

  it('a dead link, used, replaced or an address taken meanwhile, goes to the dead-link page; a malformed one never reaches the backend', async () => {
    const server = await withBackend({ 'POST /api/v1/account/email/confirm': problem(400, 'request.email_change_invalid') });
    for (const token of [null, '', 'short', `${LINK_TOKEN}x`, LINK_TOKEN]) {
      const data = token === null ? new FormData() : form({ token });
      expect(await redirectOf(() => confirmEmailAction(INITIAL_CONFIRM_EMAIL_FORM, data)), String(token)).toBe('/confirm-email');
    }
    expect(server.calls).toHaveLength(1);
    expect(setCalls).toEqual([]);
  });

  it('a backend away comes back above the button; the link may be used up, so a new one may be needed', async () => {
    signedIn();
    await withBackend({ 'POST /api/v1/account/email/confirm': problem(503, 'server.unavailable') });
    expect(await confirmEmailAction(INITIAL_CONFIRM_EMAIL_FORM, form({ token: LINK_TOKEN }))).toEqual({
      error: 'O serviço está indisponível agora. Tente de novo em instantes.',
    });
    expect(setCalls).toEqual([]);
  });

  it('is never a return path after a sign-in', () => {
    expect(safeReturnPath(`/confirm-email?token=${LINK_TOKEN}`)).toBe('/');
    expect(safeReturnPath('/confirm-email')).toBe('/');
    expect(safeReturnPath('/confirm-emails')).toBe('/confirm-emails');
  });
});
