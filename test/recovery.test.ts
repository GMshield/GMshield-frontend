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
const { requestRecoveryAction } = await import('@/app/forgot-password/actions');
const { INITIAL_FORGOT_PASSWORD_FORM } = await import('@/app/forgot-password/form-state');
const { default: ForgotPasswordPage } = await import('@/app/forgot-password/page');
const { default: ForgotPasswordSentPage } = await import('@/app/forgot-password/sent/page');
const { resetPasswordAction } = await import('@/app/reset-password/actions');
const { INITIAL_RESET_PASSWORD_FORM } = await import('@/app/reset-password/form-state');
const { default: ResetPasswordPage } = await import('@/app/reset-password/page');
const { default: SignInPage } = await import('@/app/sign-in/page');
const { safeReturnPath } = await import('@/server/session-cookies');
const { renderToStaticMarkup } = await import('react-dom/server');
const { captureOutput } = await import('./support/capture');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

/** A recovery link's token: 43 characters of Base64url. */
const LINK_TOKEN = 'recoveryTokenFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF';
const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const OLD_SESSION = 'oldSessionTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
/** A low-entropy phrase, so Gitleaks reads no secret. */
const PHRASE = 'aaaa bbbb eeee';
const EMAIL = 'ana@example.test';
const CREDENTIAL = 'configured-service-credential-0123456789';
const PENDING_COOKIE = '__Host-gmshield-pending';
const GRANT = { status: 200, body: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } };
const OPEN = { 'GET /api/v1/sign-up': { status: 200, body: { open: true } } };
const CLOSED = { 'GET /api/v1/sign-up': { status: 200, body: { open: false } } };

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

function emailForm(email: string | null): FormData {
  const data = new FormData();
  if (email !== null) {
    data.set('email', email);
  }
  return data;
}

function resetForm(token: string | null, password: string | null = PHRASE): FormData {
  const data = new FormData();
  if (token !== null) {
    data.set('token', token);
  }
  if (password !== null) {
    data.set('password', password);
  }
  return data;
}

/** The page's `<main>`, without the header's preferences form. */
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

describe('the backend calls (Story 8.3)', () => {
  it('send the address, the link and the password in JSON bodies with the service credential, logging none of it', async () => {
    const server = await withBackend({
      'POST /api/v1/password-recovery': { status: 202 },
      'POST /api/v1/password-recovery/check': { status: 204 },
      'POST /api/v1/password-recovery/reset': GRANT,
    });
    const output = captureOutput();
    expect(await accounts.requestRecovery(EMAIL, 'en')).toMatchObject({ ok: true });
    expect(await accounts.checkRecovery(LINK_TOKEN)).toMatchObject({ ok: true });
    expect(await accounts.resetPassword(LINK_TOKEN, PHRASE)).toEqual({ ok: true, data: GRANT.body });
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([
      ['POST', '/api/v1/password-recovery'],
      ['POST', '/api/v1/password-recovery/check'],
      ['POST', '/api/v1/password-recovery/reset'],
    ]);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ email: EMAIL, language: 'en' });
    expect(JSON.parse(server.calls[1]!.body)).toEqual({ token: LINK_TOKEN });
    expect(JSON.parse(server.calls[2]!.body)).toEqual({ token: LINK_TOKEN, password: PHRASE });
    for (const call of server.calls) {
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
      expect(call.url).not.toContain(LINK_TOKEN);
    }
    const logged = JSON.stringify(output.lines());
    for (const secret of [PHRASE, LINK_TOKEN, EMAIL, SESSION]) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe('the recovery request (requestRecoveryAction)', () => {
  it('sends the trimmed address and the interface language, then /forgot-password/sent, whatever the address', async () => {
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const server = await withBackend({ 'POST /api/v1/password-recovery': { status: 202 } });
    expect(await redirectOf(() => requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, emailForm(`  ${EMAIL} `)))).toBe(
      '/forgot-password/sent',
    );
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ email: EMAIL, language: 'en' });
    expect(setCalls).toEqual([]);
  });

  it('an address the backend refuses comes back under the field, as typed; any other refusal above the form', async () => {
    await withBackend({ 'POST /api/v1/password-recovery': problem(400, 'request.email_invalid') });
    expect(await requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, emailForm('a@b'))).toEqual({
      email: 'a@b',
      error: 'Informe um endereço de e-mail válido.',
      field: 'email',
    });
    cookieJar = { '__Host-gmshield-lang': 'en' };
    expect((await requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, emailForm(null))).error).toBe('Enter a valid email address.');
    await withBackend({ 'POST /api/v1/password-recovery': problem(503, 'server.unavailable') });
    const unavailable = await requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, emailForm(EMAIL));
    expect(unavailable.field).toBeNull();
    expect(unavailable.email).toBe(EMAIL);
    expect(unavailable.error).toMatch(/unavailable/);
  });

  it('a closed recovery goes back to /forgot-password, which says so', async () => {
    await withBackend({ 'POST /api/v1/password-recovery': problem(404, 'request.sign_up_closed') });
    expect(await redirectOf(() => requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, emailForm(EMAIL)))).toBe('/forgot-password');
  });
});

describe('the new password (resetPasswordAction)', () => {
  it('a malformed link goes to the dead-link page, never reaching the backend', async () => {
    const server = await withBackend({});
    for (const token of [null, '', 'short', `${LINK_TOKEN}x`, `${LINK_TOKEN.slice(1)}+`]) {
      expect(await redirectOf(() => resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(token))), String(token)).toBe(
        '/reset-password',
      );
    }
    expect(server.calls).toEqual([]);
    expect(setCalls).toEqual([]);
  });

  it('accepted: the old session ended first, the new cookie set, the return and pending cookies cleared, and /questions', async () => {
    cookieJar = { '__Host-gmshield-session': `${OLD_SESSION}.1`, '__Host-gmshield-return': '/systems', [PENDING_COOKIE]: 'x' };
    const server = await withBackend({ 'POST /api/v1/password-recovery/reset': GRANT, 'DELETE /api/v1/session': { status: 204 } });
    const output = captureOutput();
    expect(await redirectOf(() => resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(LINK_TOKEN, ` ${PHRASE} `)))).toBe(
      '/questions',
    );
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([
      ['POST', '/api/v1/password-recovery/reset'],
      ['DELETE', '/api/v1/session'],
    ]);
    // The password is sent as typed, its spaces included.
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ token: LINK_TOKEN, password: ` ${PHRASE} ` });
    expect(server.calls[1]!.headers['x-session-token']).toBe(OLD_SESSION);
    const session = setCalls.find((call) => call.name === '__Host-gmshield-session');
    expect(session?.value).toMatch(new RegExp(`^${SESSION}\\.\\d+$`));
    expect(session?.options).toMatchObject({ secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 604800 });
    expect(setCalls.find((call) => call.name === '__Host-gmshield-return')).toMatchObject({ value: '', options: { maxAge: 0 } });
    expect(setCalls.find((call) => call.name === PENDING_COOKIE)).toMatchObject({ value: '', options: { maxAge: 0, path: '/' } });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    const logged = JSON.stringify(output.lines());
    for (const secret of [LINK_TOKEN, PHRASE, SESSION, OLD_SESSION]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('without a session before, nothing is ended', async () => {
    const server = await withBackend({ 'POST /api/v1/password-recovery/reset': GRANT });
    expect(await redirectOf(() => resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(LINK_TOKEN)))).toBe('/questions');
    expect(server.calls.map((call) => call.method)).toEqual(['POST']);
  });

  it('a password the rules refuse: under the field, no cookie, and the link still usable', async () => {
    cookieJar = { '__Host-gmshield-session': `${OLD_SESSION}.1` };
    const cases: [ReturnType<typeof problem>, string][] = [
      [problem(400, 'request.password_too_short', { min: 12 }), 'A senha precisa ter pelo menos 12 caracteres.'],
      [problem(400, 'request.password_too_long', { max: 128 }), 'A senha pode ter até 128 caracteres.'],
      [problem(400, 'request.password_too_simple', { missing: ['digit'] }), 'A senha precisa de um número.'],
      [problem(400, 'request.password_breached'), 'Esta senha aparece em vazamentos conhecidos. Escolha outra.'],
    ];
    for (const [answer, text] of cases) {
      const server = await withBackend({ 'POST /api/v1/password-recovery/reset': answer });
      const state = await resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(LINK_TOKEN, 'curta'));
      expect(state, answer.body.code).toEqual({ error: text, field: 'password' });
      expect(JSON.stringify(state)).not.toContain('curta');
      expect(server.calls.map((call) => call.method)).toEqual(['POST']);
    }
    expect(setCalls).toEqual([]);
  });

  it('a used, expired or unknown link goes to the dead-link page; a closed recovery to /forgot-password; other failures stay', async () => {
    await withBackend({ 'POST /api/v1/password-recovery/reset': problem(400, 'request.recovery_invalid') });
    expect(await redirectOf(() => resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(LINK_TOKEN)))).toBe('/reset-password');
    await withBackend({ 'POST /api/v1/password-recovery/reset': problem(404, 'request.sign_up_closed') });
    expect(await redirectOf(() => resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(LINK_TOKEN)))).toBe('/forgot-password');
    await withBackend({ 'POST /api/v1/password-recovery/reset': problem(503, 'server.unavailable') });
    const unavailable = await resetPasswordAction(INITIAL_RESET_PASSWORD_FORM, resetForm(LINK_TOKEN));
    expect(unavailable.field).toBeNull();
    expect(unavailable.error).toMatch(/indisponível/);
    expect(setCalls).toEqual([]);
  });
});

describe('the recovery screens', () => {
  it('/sign-in shows "Esqueci minha senha" under the password form only while sign-up is open', async () => {
    await withBackend(OPEN);
    let html = renderToStaticMarkup(await SignInPage());
    expect(html).toMatch(/href="\/forgot-password"[^>]*>Esqueci minha senha</);
    // Under the password form, above Google.
    expect(html.indexOf('href="/forgot-password"')).toBeLessThan(html.indexOf('action="/sign-in/google"'));
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
    cookieJar = { '__Host-gmshield-lang': 'en' };
    html = renderToStaticMarkup(await SignInPage());
    expect(html).toContain('I forgot my password');
    await withBackend(CLOSED);
    expect(renderToStaticMarkup(await SignInPage())).not.toContain('/forgot-password');
  });

  it('/forgot-password: the address and "Enviar link" the one solid pill, and the way back, in both languages', async () => {
    await withBackend(OPEN);
    for (const [language, title, button] of [
      ['pt-BR', 'Esqueci minha senha', 'Enviar link'],
      ['en', 'I forgot my password', 'Send link'],
    ] as const) {
      cookieJar = { '__Host-gmshield-lang': language };
      const html = renderToStaticMarkup(await ForgotPasswordPage());
      expect(html).toContain(title);
      expect(html).toContain('name="email"');
      expect(html).toContain('type="email"');
      expect(html).not.toContain('name="password"');
      expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`data-variant="solid"[^>]*>(<[^>]+>)*${button}<`));
      expect(mainOf(html)).toContain('href="/sign-in"');
    }
  });

  it('/forgot-password while closed: says recovery is not open yet, with no form', async () => {
    await withBackend(CLOSED);
    for (const [language, text] of [
      ['pt-BR', 'A recuperação de senha ainda não está aberta'],
      ['en', 'Password recovery is not open yet'],
    ] as const) {
      cookieJar = { '__Host-gmshield-lang': language };
      const html = renderToStaticMarkup(await ForgotPasswordPage());
      expect(html).toContain(text);
      expect(mainOf(html)).not.toContain('<form');
      expect(mainOf(html)).toContain('href="/sign-in"');
    }
  });

  it('/forgot-password sends a signed-in visitor to /questions', async () => {
    cookieJar = { '__Host-gmshield-session': `${SESSION}.1` };
    await withBackend({
      ...OPEN,
      'GET /api/v1/me': { status: 200, body: { id: '0f8fad5b-d9cb-469f-a165-70867728950e', username: 'Mestre_Ana', tier: 'ordinary' } },
    });
    expect(await redirectOf(() => ForgotPasswordPage())).toBe('/questions');
  });

  it('/forgot-password/sent: the same words whatever the address, naming none', async () => {
    let html = renderToStaticMarkup(await ForgotPasswordSentPage());
    expect(html).toContain('Se houver uma conta com este endereço, enviamos um link. Ele vale por 30 minutos.');
    expect(html).not.toContain('@');
    expect(mainOf(html)).not.toContain('<form');
    cookieJar = { '__Host-gmshield-lang': 'en' };
    html = renderToStaticMarkup(await ForgotPasswordSentPage());
    expect(html).toContain('If there is an account with this address, we sent a link. It lasts 30 minutes.');
    expect(mainOf(html)).toContain('href="/sign-in"');
  });

  it('/reset-password with a usable link: checks it without using it, then "Nova senha" and "Salvar senha" the one solid pill', async () => {
    const server = await withBackend({ 'POST /api/v1/password-recovery/check': { status: 204 } });
    const html = renderToStaticMarkup(await ResetPasswordPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([['POST', '/api/v1/password-recovery/check']]);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ token: LINK_TOKEN });
    expect(html).toContain('Nova senha');
    expect(html).toContain('type="password"');
    expect(html).toMatch(/autocomplete="new-password"/i);
    expect(html).toContain(`name="token" value="${LINK_TOKEN}"`);
    expect(html).toContain('Pelo menos 12 caracteres');
    expect(html).not.toContain('vazamentos');
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(html).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Salvar senha</);
    expect(setCalls).toEqual([]);
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const en = renderToStaticMarkup(await ResetPasswordPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(en).toContain('New password');
    expect(en).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Save password</);
  });

  it('/reset-password with a dead link: "Este link não vale mais" and "Pedir outro link"; a malformed one never reaches the backend', async () => {
    const server = await withBackend({ 'POST /api/v1/password-recovery/check': problem(400, 'request.recovery_invalid') });
    for (const token of [undefined, '', 'short', `${LINK_TOKEN}x`, ['a', 'b'], LINK_TOKEN]) {
      const html = renderToStaticMarkup(await ResetPasswordPage({ searchParams: Promise.resolve({ token }) }));
      expect(html, String(token)).toContain('Este link não vale mais');
      expect(html).toMatch(/<a[^>]*data-variant="solid"[^>]*href="\/forgot-password"[^>]*>Pedir outro link</);
      expect(mainOf(html)).not.toContain('<form');
      expect(mainOf(html)).toContain('href="/sign-in"');
      expect(html).not.toContain(LINK_TOKEN);
    }
    // Only the well-formed token was checked.
    expect(server.calls).toHaveLength(1);
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const en = renderToStaticMarkup(await ResetPasswordPage());
    expect(en).toContain('This link is no longer valid');
    expect(en).toContain('Ask for another link');
  });

  it('/reset-password while closed says so; with the backend away it says why, with no form', async () => {
    await withBackend({ 'POST /api/v1/password-recovery/check': problem(404, 'request.sign_up_closed') });
    let html = renderToStaticMarkup(await ResetPasswordPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(html).toContain('A recuperação de senha ainda não está aberta');
    expect(mainOf(html)).not.toContain('<form');
    expect(mainOf(html)).toContain('href="/sign-in"');
    await withBackend({ 'POST /api/v1/password-recovery/check': problem(503, 'server.unavailable') });
    captureOutput();
    html = renderToStaticMarkup(await ResetPasswordPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(html).toContain('Não foi possível abrir este link');
    expect(html).toMatch(/indisponível/);
    expect(mainOf(html)).not.toContain('<form');
    expect(mainOf(html)).toContain('href="/sign-in"');
  });

  it('a sign-in never returns to a recovery page', () => {
    for (const path of ['/forgot-password', '/forgot-password/sent', `/reset-password?token=${LINK_TOKEN}`, '/%72eset-password']) {
      expect(safeReturnPath(path), path).toBe('/');
    }
    expect(safeReturnPath('/reset-passwords')).toBe('/reset-passwords');
  });
});
