import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Story 8.5: every guarded form shows the backend's wait, and the visitor's address reaches the backend only from the
// header the setting names, never from a browser's own x-client-address.
let cookieJar: Record<string, string> = {};
let incoming: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01', ...incoming }),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: (name: string, value: string) => {
      cookieJar[name] = value;
    },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const { passwordSignInAction } = await import('@/app/sign-in/actions');
const { INITIAL_PASSWORD_SIGN_IN_FORM } = await import('@/app/sign-in/form-state');
const { signUpAction } = await import('@/app/sign-up/actions');
const { INITIAL_SIGN_UP_FORM } = await import('@/app/sign-up/form-state');
const { resendSignUpAction } = await import('@/app/sign-up/sent/actions');
const { INITIAL_RESEND_FORM } = await import('@/app/sign-up/sent/form-state');
const { requestRecoveryAction } = await import('@/app/forgot-password/actions');
const { INITIAL_FORGOT_PASSWORD_FORM } = await import('@/app/forgot-password/form-state');
const { changeEmailAction, changePasswordAction } = await import('@/app/(signed-in)/account/actions');
const { INITIAL_CHANGE_EMAIL_FORM, INITIAL_CHANGE_PASSWORD_FORM } = await import('@/app/(signed-in)/account/form-state');
const { captureOutput } = await import('./support/capture');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const CREDENTIAL = 'configured-service-credential-0123456789';
const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const PENDING = 'pendingTokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
/** A low-entropy phrase, so Gitleaks reads no secret. */
const PHRASE = 'aaaa bbbb cccc';

function tooMany(code: string, seconds: number) {
  return {
    status: 429,
    headers: { 'Retry-After': String(seconds) },
    body: { type: `urn:gmshield:problem:${code}`, title: 'x', status: 429, category: 'request', code, params: { retryAfterSeconds: seconds }, traceId: 't' },
  };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
}

let backend: Scripted | undefined;
async function useBackend(routes: Parameters<typeof startScripted>[0], addressHeader = ''): Promise<Scripted> {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  vi.stubEnv('GMSHIELD_CLIENT_ADDRESS_HEADER', addressHeader);
  return backend;
}

beforeEach(() => {
  cookieJar = {};
  incoming = {};
  captureOutput();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the wait of a 429 on every guarded form (Story 8.5)', () => {
  it('sign-in: "Tente de novo em 1 minuto" above the form, the login kept, nothing redirected', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': tooMany('request.too_many_attempts', 42) });
    const state = await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE }));
    expect(state).toEqual({ login: 'mestre_ana', error: 'Muitas tentativas. Tente de novo em 1 minuto.' });
    expect(cookieJar).toEqual({});
  });

  it('sign-in in English: the wait in minutes', async () => {
    await useBackend({ 'POST /api/v1/sign-in/password': tooMany('request.too_many_attempts', 120) });
    cookieJar = { '__Host-gmshield-lang': 'en' };
    const state = await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE }));
    expect(state.error).toBe('Too many attempts. Try again in 2 minutes.');
  });

  it('sign-up: the wait above the form, with no field marked and what was typed kept', async () => {
    await useBackend({ 'POST /api/v1/sign-up': tooMany('request.too_many_attempts', 240) });
    const state = await signUpAction(
      INITIAL_SIGN_UP_FORM,
      form({ username: 'mestre_ana', email: 'ana@example.test', password: PHRASE, terms: 'accepted', termsVersion: '2026-12-03' }),
    );
    expect(state).toEqual({
      username: 'mestre_ana',
      email: 'ana@example.test',
      termsAccepted: true,
      termsVersion: '2026-12-03',
      error: 'Muitas tentativas. Tente de novo em 4 minutos.',
      field: null,
    });
    expect(cookieJar).toEqual({});
  });

  it('sign-up at the day total of mails: the mail-limit text, in hours', async () => {
    await useBackend({ 'POST /api/v1/sign-up': tooMany('request.mail_limit', 3 * 3600) });
    const state = await signUpAction(
      INITIAL_SIGN_UP_FORM,
      form({ username: 'mestre_ana', email: 'ana@example.test', password: PHRASE, terms: 'accepted' }),
    );
    expect(state.error).toBe('Não conseguimos enviar e-mails agora. Tente de novo em 3 horas.');
  });

  it('"Enviar de novo": the wait above the button, the pending kept for another try', async () => {
    await useBackend({ 'POST /api/v1/sign-up/resend': tooMany('request.mail_limit', 5400) });
    cookieJar = { '__Host-gmshield-pending': PENDING };
    const state = await resendSignUpAction(INITIAL_RESEND_FORM);
    expect(state).toEqual({ outcome: 'failed', error: 'Não conseguimos enviar e-mails agora. Tente de novo em 90 minutos.', serial: 1 });
    expect(cookieJar['__Host-gmshield-pending']).toBe(PENDING);
  });

  it('recovery: the wait above the form, the address kept and not marked', async () => {
    await useBackend({ 'POST /api/v1/password-recovery': tooMany('request.too_many_attempts', 60) });
    const state = await requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, form({ email: 'ana@example.test' }));
    expect(state).toEqual({ email: 'ana@example.test', error: 'Muitas tentativas. Tente de novo em 1 minuto.', field: null });
  });

  it('the password and email forms on /account: the wait above each form, nothing redirected', async () => {
    await useBackend({
      'POST /api/v1/account/password': tooMany('request.too_many_attempts', 120),
      'POST /api/v1/account/email': tooMany('request.mail_limit', 7200),
    });
    cookieJar = { '__Host-gmshield-session': `${SESSION}.${Math.floor(Date.now() / 1000) + 600}` };
    const password = await changePasswordAction(INITIAL_CHANGE_PASSWORD_FORM, form({ currentPassword: PHRASE, newPassword: 'aaaa bbbb gggg' }));
    expect(password).toEqual({ error: 'Muitas tentativas. Tente de novo em 2 minutos.', field: null });
    const email = await changeEmailAction(INITIAL_CHANGE_EMAIL_FORM, form({ email: 'nova@example.test', currentPassword: PHRASE }));
    expect(email).toEqual({
      email: 'nova@example.test',
      error: 'Não conseguimos enviar e-mails agora. Tente de novo em 2 horas.',
      field: null,
      sent: false,
    });
  });
});

describe('the client address the backend receives (Story 8.5)', () => {
  const SIGNED_OUT = tooMany('request.too_many_attempts', 60);

  it('none without the setting, and never the browser\'s own x-client-address', async () => {
    const server = await useBackend({ 'POST /api/v1/sign-in/password': SIGNED_OUT });
    incoming = { 'x-client-address': '203.0.113.66', 'cf-connecting-ip': '198.51.100.7' };
    await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE }));
    expect(server.calls[0]?.headers['x-client-address']).toBeUndefined();
  });

  it('the literal IP of the header the setting names, replacing a forged one', async () => {
    const server = await useBackend({ 'POST /api/v1/sign-in/password': SIGNED_OUT, 'POST /api/v1/password-recovery': SIGNED_OUT }, 'cf-connecting-ip');
    incoming = { 'x-client-address': '203.0.113.66', 'cf-connecting-ip': '2001:db8::7' };
    await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE }));
    await requestRecoveryAction(INITIAL_FORGOT_PASSWORD_FORM, form({ email: 'ana@example.test' }));
    expect(server.calls.map((call) => call.headers['x-client-address'])).toEqual(['2001:db8::7', '2001:db8::7']);
  });

  it('none when the named header is absent or not one IP', async () => {
    const server = await useBackend({ 'POST /api/v1/sign-in/password': SIGNED_OUT }, 'cf-connecting-ip');
    for (const value of [null, 'unknown', '198.51.100.7, 10.0.0.1']) {
      incoming = value === null ? { 'x-client-address': '203.0.113.66' } : { 'x-client-address': '203.0.113.66', 'cf-connecting-ip': value };
      await passwordSignInAction(INITIAL_PASSWORD_SIGN_IN_FORM, form({ login: 'mestre_ana', password: PHRASE }));
    }
    expect(server.calls.map((call) => call.headers['x-client-address'])).toEqual([undefined, undefined, undefined]);
  });
});
