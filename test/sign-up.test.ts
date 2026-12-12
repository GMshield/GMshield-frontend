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
const { confirmSignUpAction } = await import('@/app/confirm/actions');
const { INITIAL_CONFIRM_FORM } = await import('@/app/confirm/form-state');
const { default: ConfirmPage } = await import('@/app/confirm/page');
const { signUpAction } = await import('@/app/sign-up/actions');
const { INITIAL_SIGN_UP_FORM } = await import('@/app/sign-up/form-state');
const { resendSignUpAction } = await import('@/app/sign-up/sent/actions');
const { INITIAL_RESEND_FORM } = await import('@/app/sign-up/sent/form-state');
const { signInNoticeFrom } = await import('@/app/sign-in/notice');
const { default: SignInPage } = await import('@/app/sign-in/page');
const { default: SignUpPage } = await import('@/app/sign-up/page');
const { default: SignUpSentPage } = await import('@/app/sign-up/sent/page');
const { renderToStaticMarkup } = await import('react-dom/server');
const { TERMS_VERSION } = await import('@/terms');
const { captureOutput } = await import('./support/capture');
const { closedAddress, startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

/** A link's token: 43 characters of Base64url. */
const LINK_TOKEN = 'linkTokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const PASSWORD = 'Lanterna-Azul-77';
const CREDENTIAL = 'configured-service-credential-0123456789';
/** A sign-up's pending: 43 characters of Base64url. */
const PENDING = 'pendingSignUpEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';
const PENDING_COOKIE = '__Host-gmshield-pending';
const ACCEPTED = { status: 202, body: { pending: PENDING } };
const GRANT = { status: 200, body: { sessionToken: SESSION, expiresInSeconds: 604800, renewAfterSeconds: 900 } };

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

function form(values: { username?: string; email?: string; password?: string; terms?: boolean; termsVersion?: string }): FormData {
  const data = new FormData();
  data.set('username', values.username ?? 'Mestre_Ana');
  data.set('email', values.email ?? 'ana@example.test');
  data.set('password', values.password ?? PASSWORD);
  data.set('termsVersion', values.termsVersion ?? TERMS_VERSION);
  if (values.terms ?? true) {
    data.set('terms', 'accepted');
  }
  return data;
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

describe('the backend calls (Story 8.1)', () => {
  it('ask whether sign-up is open: false when closed, refused or unreachable', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    expect(await accounts.signUpOpen()).toBe(true);
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: false } } });
    expect(await accounts.signUpOpen()).toBe(false);
    await withBackend({ 'GET /api/v1/sign-up': problem(500, 'server.unexpected') });
    captureOutput();
    expect(await accounts.signUpOpen()).toBe(false);
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    expect(await accounts.signUpOpen()).toBe(false);
    // Without settings at all (a test, a broken start), the link is simply not shown.
    vi.stubEnv('GMSHIELD_BACKEND_URL', '');
    expect(await accounts.signUpOpen()).toBe(false);
  });

  it('send the sign-up and the link in JSON bodies with the service credential, logging none of it', async () => {
    const server = await withBackend({
      'POST /api/v1/sign-up': ACCEPTED,
      'POST /api/v1/sign-up/confirm': GRANT,
      'POST /api/v1/sign-up/resend': { status: 202 },
    });
    const output = captureOutput();
    const body = { username: 'Mestre_Ana', email: 'ana@example.test', password: PASSWORD, termsAccepted: true, termsVersion: TERMS_VERSION, language: 'en' as const };
    expect(await accounts.signUp(body)).toEqual({ ok: true, data: { pending: PENDING } });
    expect(await accounts.confirmSignUp(LINK_TOKEN, PASSWORD)).toEqual({ ok: true, data: GRANT.body });
    expect(await accounts.resendSignUp(PENDING, 'pt-BR')).toMatchObject({ ok: true });
    expect(JSON.parse(server.calls[0]!.body)).toEqual(body);
    expect(JSON.parse(server.calls[1]!.body)).toEqual({ token: LINK_TOKEN, password: PASSWORD });
    expect(server.calls[2]!.url).toBe('/api/v1/sign-up/resend');
    expect(JSON.parse(server.calls[2]!.body)).toEqual({ pending: PENDING, language: 'pt-BR' });
    for (const call of server.calls) {
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
      expect(call.url).not.toContain(LINK_TOKEN);
      expect(call.url).not.toContain(PENDING);
    }
    const logged = JSON.stringify(output.lines());
    for (const secret of [PASSWORD, LINK_TOKEN, 'ana@example.test', 'Mestre_Ana', SESSION, PENDING]) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe('the sign-up form (signUpAction)', () => {
  it('sends what was typed and the interface language, then goes to /sign-up/sent, whatever the address', async () => {
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const server = await withBackend({ 'POST /api/v1/sign-up': ACCEPTED });
    expect(await redirectOf(() => signUpAction(INITIAL_SIGN_UP_FORM, form({ username: '  Mestre_Ana ', email: ' ana@example.test ', password: ` ${PASSWORD} ` })))).toBe(
      '/sign-up/sent',
    );
    // The password is sent as typed, its spaces included.
    expect(JSON.parse(server.calls[0]!.body)).toEqual({
      username: 'Mestre_Ana',
      email: 'ana@example.test',
      password: ` ${PASSWORD} `,
      termsAccepted: true,
      termsVersion: TERMS_VERSION,
      language: 'en',
    });
    // The pending is kept for "Enviar de novo" before going on, for the backend's hour.
    expect(setCalls).toEqual([
      { name: PENDING_COOKIE, value: PENDING, options: { secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 3600 } },
    ]);
  });

  it('an answer without a usable pending clears an earlier one, so the button never mails another account', async () => {
    for (const body of [{}, { pending: 'short' }, { pending: `${PENDING};x` }]) {
      setCalls = [];
      cookieJar = { [PENDING_COOKIE]: PENDING };
      await withBackend({ 'POST /api/v1/sign-up': { status: 202, body } });
      expect(await redirectOf(() => signUpAction(INITIAL_SIGN_UP_FORM, form({})))).toBe('/sign-up/sent');
      expect(setCalls).toEqual([{ name: PENDING_COOKIE, value: '', options: expect.objectContaining({ maxAge: 0, path: '/' }) }]);
    }
  });

  it('a refused sign-up keeps no pending', async () => {
    for (const answer of [problem(409, 'request.username_taken'), problem(503, 'server.unavailable')]) {
      await withBackend({ 'POST /api/v1/sign-up': answer });
      await signUpAction(INITIAL_SIGN_UP_FORM, form({}));
    }
    expect(setCalls).toEqual([]);
  });

  it('puts each refusal under its field, keeps the username, the address and the terms, and never returns the password', async () => {
    const cases: [ReturnType<typeof problem>, string, string][] = [
      [problem(409, 'request.username_taken'), 'username', 'Este nome de usuário já está em uso.'],
      [problem(400, 'request.username_invalid', { min: 3, max: 24 }), 'username', 'Use de 3 a 24 caracteres: letras de a a z, maiúsculas ou minúsculas, números, "_", "." e "-".'],
      [problem(400, 'request.email_invalid'), 'email', 'Informe um endereço de e-mail válido.'],
      [problem(400, 'request.password_too_short', { min: 12 }), 'password', 'A senha precisa ter pelo menos 12 caracteres.'],
      [problem(400, 'request.password_too_long', { max: 128 }), 'password', 'A senha pode ter até 128 caracteres.'],
      [problem(400, 'request.password_too_simple', { missing: ['uppercase', 'special'] }), 'password', 'A senha precisa de uma letra maiúscula e um caractere especial.'],
      [problem(400, 'request.password_breached'), 'password', 'Esta senha aparece em vazamentos conhecidos. Escolha outra.'],
      [problem(400, 'request.terms_required'), 'terms', 'Aceite os termos de uso e o aviso de privacidade para continuar.'],
    ];
    for (const [answer, field, text] of cases) {
      await withBackend({ 'POST /api/v1/sign-up': answer });
      const state = await signUpAction(INITIAL_SIGN_UP_FORM, form({ terms: field !== 'terms' }));
      expect(state, answer.body.code).toEqual({ username: 'Mestre_Ana', email: 'ana@example.test', termsAccepted: field !== 'terms', termsVersion: TERMS_VERSION, error: text, field });
      expect(JSON.stringify(state)).not.toContain(PASSWORD);
    }
  });

  it('terms that changed since the form was opened: under the box, unticked, the rest kept, and the current version next (Story 10.2)', async () => {
    const server = await withBackend({ 'POST /api/v1/sign-up': problem(409, 'request.terms_outdated') });
    const state = await signUpAction(INITIAL_SIGN_UP_FORM, form({ termsVersion: '2026-11-16-draft' }));
    expect(JSON.parse(server.calls[0]!.body)).toMatchObject({ termsVersion: '2026-11-16-draft' });
    expect(state).toEqual({
      username: 'Mestre_Ana',
      email: 'ana@example.test',
      termsAccepted: false,
      termsVersion: TERMS_VERSION,
      error: 'Os termos de uso e o aviso de privacidade mudaram. Leia de novo e aceite a versão atual.',
      field: 'terms',
    });
    expect(setCalls).toEqual([]);
  });

  it('any other refusal above the form; a closed sign-up back to /sign-up', async () => {
    await withBackend({ 'POST /api/v1/sign-up': problem(503, 'server.unavailable') });
    const unavailable = await signUpAction(INITIAL_SIGN_UP_FORM, form({}));
    expect(unavailable.field).toBeNull();
    expect(unavailable.error).toMatch(/indisponível/);
    for (const code of ['request.__proto__', 'request.toString', 'request.new_thing']) {
      await withBackend({ 'POST /api/v1/sign-up': problem(400, code) });
      expect((await signUpAction(INITIAL_SIGN_UP_FORM, form({}))).field, code).toBeNull();
    }
    await withBackend({ 'POST /api/v1/sign-up': problem(404, 'request.sign_up_closed') });
    expect(await redirectOf(() => signUpAction(INITIAL_SIGN_UP_FORM, form({})))).toBe('/sign-up');
  });
});

describe('the confirmation link (/confirm and confirmSignUpAction)', () => {
  const OLD_SESSION = 'oldSessionTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCC';

  function confirmForm(token: string | null, password: string | null = PASSWORD): FormData {
    const data = new FormData();
    if (token !== null) {
      data.set('token', token);
    }
    if (password !== null) {
      data.set('password', password);
    }
    return data;
  }

  it('opening the link changes nothing: "Confirme sua conta", a password field and "Confirmar" the one solid pill', async () => {
    const server = await withBackend({});
    const html = renderToStaticMarkup(await ConfirmPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(html).toContain('Confirme sua conta');
    expect(html).toContain('name="password"');
    expect(html).toContain('type="password"');
    expect(html).toContain(`name="token" value="${LINK_TOKEN}"`);
    expect(html.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(html).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Confirmar</);
    expect(server.calls).toEqual([]);
    expect(setCalls).toEqual([]);
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const en = renderToStaticMarkup(await ConfirmPage({ searchParams: Promise.resolve({ token: LINK_TOKEN }) }));
    expect(en).toContain('Confirm your account');
    expect(en).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Confirm</);
  });

  it('a malformed link goes straight to the sign-in screen, from the page or the action, never reaching the backend', async () => {
    const server = await withBackend({});
    for (const token of [undefined, '', 'short', `${LINK_TOKEN}x`, `${LINK_TOKEN.slice(1)}+`, ['a', 'b']]) {
      expect(await redirectOf(() => ConfirmPage({ searchParams: Promise.resolve({ token }) })), String(token)).toBe(
        '/sign-in?signIn=request.confirmation_invalid',
      );
    }
    for (const token of [null, '', 'short', `${LINK_TOKEN}x`]) {
      expect(await redirectOf(() => confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(token))), String(token)).toBe(
        '/sign-in?signIn=request.confirmation_invalid',
      );
    }
    expect(server.calls).toEqual([]);
    expect(setCalls).toEqual([]);
  });

  it('the right password: the old session ended first, the new cookie set, the return cookie cleared, and /questions', async () => {
    cookieJar = { '__Host-gmshield-session': `${OLD_SESSION}.1`, '__Host-gmshield-return': '/systems' };
    const server = await withBackend({ 'POST /api/v1/sign-up/confirm': GRANT, 'DELETE /api/v1/session': { status: 204 } });
    const output = captureOutput();
    expect(await redirectOf(() => confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN, ` ${PASSWORD} `)))).toBe(
      '/questions',
    );
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([
      ['POST', '/api/v1/sign-up/confirm'],
      ['DELETE', '/api/v1/session'],
    ]);
    // The password is sent as typed, its spaces included.
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ token: LINK_TOKEN, password: ` ${PASSWORD} ` });
    expect(server.calls[1]!.headers['x-session-token']).toBe(OLD_SESSION);
    const session = setCalls.find((call) => call.name === '__Host-gmshield-session');
    expect(session?.value).toMatch(new RegExp(`^${SESSION}\\.\\d+$`));
    expect(session?.options).toMatchObject({ secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 604800 });
    expect(setCalls.find((call) => call.name === '__Host-gmshield-return')).toMatchObject({ value: '', options: { maxAge: 0 } });
    // The sign-up is done: "Enviar de novo" has nothing left to send.
    expect(setCalls.find((call) => call.name === PENDING_COOKIE)).toMatchObject({ value: '', options: { maxAge: 0, path: '/' } });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    const logged = JSON.stringify(output.lines());
    for (const secret of [LINK_TOKEN, PASSWORD, SESSION, OLD_SESSION]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('without a session before, nothing is ended', async () => {
    const server = await withBackend({ 'POST /api/v1/sign-up/confirm': GRANT });
    expect(await redirectOf(() => confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN)))).toBe('/questions');
    expect(server.calls.map((call) => call.method)).toEqual(['POST']);
  });

  it('a wrong password: the message under the field, no cookie, the old session kept, and the link still usable', async () => {
    cookieJar = { '__Host-gmshield-session': `${OLD_SESSION}.1` };
    const server = await withBackend({ 'POST /api/v1/sign-up/confirm': problem(400, 'request.password_wrong') });
    const state = await confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN, 'Outra-Senha-Longa-1'));
    expect(state).toEqual({
      error:
        'Esta não é a senha que você escolheu no cadastro. Se não lembrar dela, cadastre-se de novo com o mesmo endereço: isso define uma nova senha e envia um novo link.',
      field: 'password',
    });
    expect(server.calls.map((call) => call.method)).toEqual(['POST']);
    expect(setCalls).toEqual([]);
    cookieJar = { '__Host-gmshield-lang': 'en' };
    expect((await confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN, null))).error).toBe(
      'This is not the password you chose when you signed up. If you do not remember it, sign up again with the same address: that sets a new password and sends a new link.',
    );
    expect(JSON.parse(server.calls[1]!.body)).toEqual({ token: LINK_TOKEN, password: '' });
  });

  it('a used, expired or unknown link says why on the sign-in screen; a closed sign-up goes to /sign-up; others stay', async () => {
    await withBackend({ 'POST /api/v1/sign-up/confirm': problem(400, 'request.confirmation_invalid') });
    expect(await redirectOf(() => confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN)))).toBe(
      '/sign-in?signIn=request.confirmation_invalid',
    );
    await withBackend({ 'POST /api/v1/sign-up/confirm': problem(404, 'request.sign_up_closed') });
    expect(await redirectOf(() => confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN)))).toBe('/sign-up');
    await withBackend({ 'POST /api/v1/sign-up/confirm': problem(503, 'server.unavailable') });
    const unavailable = await confirmSignUpAction(INITIAL_CONFIRM_FORM, confirmForm(LINK_TOKEN));
    expect(unavailable.field).toBeNull();
    expect(unavailable.error).toMatch(/indisponível/);
    expect(setCalls).toEqual([]);
    expect(signInNoticeFrom('request.confirmation_invalid')).toBe('request.confirmation_invalid');
  });
});

describe('the sign-up screens', () => {
  it('/sign-in links to /sign-up only while sign-up is open', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    let html = renderToStaticMarkup(await SignInPage());
    expect(html).toContain('href="/sign-up"');
    expect(html).toContain('Criar conta com e-mail e senha');
    cookieJar = { '__Host-gmshield-lang': 'en' };
    html = renderToStaticMarkup(await SignInPage());
    expect(html).toContain('Create an account with email and password');
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: false } } });
    expect(renderToStaticMarkup(await SignInPage())).not.toContain('href="/sign-up"');
  });

  it('/sign-in shows a used or expired link once, from the query', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ signIn: 'request.confirmation_invalid' }) }));
    expect(html).toContain('Este link de confirmação não vale mais.');
  });

  it('/sign-up: the form, "Criar conta" the one solid pill, Google beside it, and the way back to sign-in', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    const html = renderToStaticMarkup(await SignUpPage());
    for (const name of ['username', 'email', 'password', 'terms']) {
      expect(html).toContain(`name="${name}"`);
    }
    // The terms' dialog is a layer of its own, with its own one solid pill; the screen under it has one.
    const [screenHtml, dialog = ''] = html.split(/<dialog[^>]*>|<\/dialog>/).reduce<[string, string?]>(
      ([outside, inside], part, index) => (index % 2 === 0 ? [outside + part, inside] : [outside, (inside ?? '') + part]),
      [''],
    );
    expect(screenHtml.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(screenHtml).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Criar conta</);
    expect(dialog.match(/data-variant="solid"/g)).toHaveLength(1);
    expect(dialog).toMatch(/data-variant="solid"[^>]*>(<[^>]+>)*Li e aceito</);
    expect(html).toContain('action="/sign-in/google"');
    expect(html).toContain('Continuar com Google');
    expect(html).toContain('href="/sign-in"');
    expect(html).not.toContain('O cadastro ainda não está aberto');
  });

  it('/sign-up sends a signed-in visitor to /questions, and shows the form behind an ended session', async () => {
    cookieJar = { '__Host-gmshield-session': `${SESSION}.1` };
    await withBackend({
      'GET /api/v1/sign-up': { status: 200, body: { open: true } },
      'GET /api/v1/me': { status: 200, body: { id: '0f8fad5b-d9cb-469f-a165-70867728950e', username: 'Mestre_Ana', tier: 'ordinary' } },
    });
    expect(await redirectOf(() => SignUpPage())).toBe('/questions');
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } }, 'GET /api/v1/me': problem(401, 'session.required') });
    expect(renderToStaticMarkup(await SignUpPage())).toContain('name="password"');
  });

  it('/sign-up has no maxLength on the username or the password: the backend refuses with its code', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: true } } });
    const html = renderToStaticMarkup(await SignUpPage());
    for (const name of ['username', 'password']) {
      expect(html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0], name).not.toContain('maxLength');
      expect(html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0], name).not.toContain('maxlength');
    }
  });

  it('/sign-up while closed (or the backend away): says sign-up is not open yet, with no form', async () => {
    await withBackend({ 'GET /api/v1/sign-up': { status: 200, body: { open: false } } });
    for (const language of ['pt-BR', 'en']) {
      cookieJar = { '__Host-gmshield-lang': language };
      const html = renderToStaticMarkup(await SignUpPage());
      expect(html).toContain(language === 'en' ? 'Sign-up is not open yet' : 'O cadastro ainda não está aberto');
      expect(html).not.toContain('name="password"');
      expect(html).toContain('href="/sign-in"');
    }
    captureOutput();
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    expect(renderToStaticMarkup(await SignUpPage())).not.toContain('name="password"');
  });

  it('/sign-up/sent: "Confirme seu endereço pelo link que enviamos.", naming no address', async () => {
    let html = renderToStaticMarkup(await SignUpSentPage());
    expect(html).toContain('Confirme seu endereço pelo link que enviamos.');
    expect(html).toContain('24 horas');
    expect(html).not.toContain('@');
    cookieJar = { '__Host-gmshield-lang': 'en' };
    html = renderToStaticMarkup(await SignUpSentPage());
    expect(html).toContain('Confirm your address with the link we sent.');
    expect(html).toContain('href="/sign-in"');
  });

  it('/sign-up/sent opened directly (no pending cookie, or a value that cannot be one): the message without "Enviar de novo"', async () => {
    for (const jar of [{}, { [PENDING_COOKIE]: 'short' }, { [PENDING_COOKIE]: '' }] as Record<string, string>[]) {
      cookieJar = jar;
      const html = renderToStaticMarkup(await SignUpSentPage());
      expect(html).toContain('Confirme seu endereço pelo link que enviamos.');
      expect(html).not.toContain('Enviar de novo');
      // The only form is the header's preferences.
      expect(html.slice(html.indexOf('<main'))).not.toContain('<form');
    }
  });

  it('/sign-up/sent with a pending sign-up: "Enviar de novo" an outlined pill in a form, never a solid one, in both languages', async () => {
    for (const [language, label] of [['pt-BR', 'Enviar de novo'], ['en', 'Send again']] as const) {
      cookieJar = { [PENDING_COOKIE]: PENDING, '__Host-gmshield-lang': language };
      const html = renderToStaticMarkup(await SignUpSentPage());
      expect(html).toMatch(new RegExp(`<button[^>]*type="submit"[^>]*data-variant="default"[^>]*>(<[^>]+>)*${label}<`));
      expect(html).not.toContain('data-variant="solid"');
      // The pending stays in its HttpOnly cookie: never in the page.
      expect(html).not.toContain(PENDING);
    }
  });
});

describe('"Enviar de novo" (resendSignUpAction, Story 8.1 part B)', () => {
  it('sends the kept pending and the interface language, and says the link went again; the cookie stays', async () => {
    cookieJar = { [PENDING_COOKIE]: PENDING, '__Host-gmshield-lang': 'en' };
    const server = await withBackend({ 'POST /api/v1/sign-up/resend': { status: 202 } });
    const output = captureOutput();
    expect(await resendSignUpAction(INITIAL_RESEND_FORM)).toEqual({ outcome: 'sent', error: null, serial: 1 });
    expect(server.calls.map((call) => [call.method, call.url])).toEqual([['POST', '/api/v1/sign-up/resend']]);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ pending: PENDING, language: 'en' });
    expect(setCalls).toEqual([]);
    expect(JSON.stringify(output.lines())).not.toContain(PENDING);
  });

  it('an expired or unknown pending clears the cookie and says the request expired', async () => {
    cookieJar = { [PENDING_COOKIE]: PENDING };
    await withBackend({ 'POST /api/v1/sign-up/resend': problem(400, 'request.pending_invalid') });
    expect(await resendSignUpAction(INITIAL_RESEND_FORM)).toEqual({ outcome: 'expired', error: null, serial: 1 });
    expect(setCalls).toEqual([{ name: PENDING_COOKIE, value: '', options: expect.objectContaining({ maxAge: 0, path: '/', httpOnly: true }) }]);
  });

  it('without a pending cookie the backend is not asked, and the request reads as expired', async () => {
    const server = await withBackend({});
    for (const jar of [{}, { [PENDING_COOKIE]: 'not-a-pending' }] as Record<string, string>[]) {
      cookieJar = jar;
      expect(await resendSignUpAction(INITIAL_RESEND_FORM)).toEqual({ outcome: 'expired', error: null, serial: 1 });
    }
    expect(server.calls).toEqual([]);
  });

  it('a closed sign-up goes to /sign-up; any other failure is said and the cookie stays for another try', async () => {
    cookieJar = { [PENDING_COOKIE]: PENDING };
    await withBackend({ 'POST /api/v1/sign-up/resend': problem(404, 'request.sign_up_closed') });
    expect(await redirectOf(() => resendSignUpAction(INITIAL_RESEND_FORM))).toBe('/sign-up');
    await withBackend({ 'POST /api/v1/sign-up/resend': problem(503, 'server.unavailable') });
    const unavailable = await resendSignUpAction(INITIAL_RESEND_FORM);
    expect(unavailable.outcome).toBe('failed');
    expect(unavailable.error).toMatch(/indisponível/);
    captureOutput();
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    expect((await resendSignUpAction(INITIAL_RESEND_FORM)).outcome).toBe('failed');
    expect(setCalls).toEqual([]);
  });
});
