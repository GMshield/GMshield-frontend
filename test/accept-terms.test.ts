import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: () => undefined,
  }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));
const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const { acceptTermsAction } = await import('@/app/accept-terms/actions');
const { INITIAL_ACCEPT_TERMS_FORM } = await import('@/app/accept-terms/form-state');
const { default: AcceptTermsPage, generateMetadata } = await import('@/app/accept-terms/page');
const { TERMS_VERSION } = await import('@/terms');
const { renderToStaticMarkup } = await import('react-dom/server');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const me = (termsAccepted?: boolean) => ({
  status: 200,
  body: { id: '0190a0b0-0000-7000-8000-0000000000a1', username: 'Mestre_Ana', termsAccepted },
});

function problem(status: number, code: string, params: Record<string, number> = {}) {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params, traceId: 't' } };
}

let backend: Scripted | undefined;
async function withBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  await backend?.close();
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', 'configured-service-credential-0123456789');
  return backend;
}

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

const page = (next?: string | string[]) => AcceptTermsPage({ searchParams: Promise.resolve({ next }) });

function form(values: Record<string, string> = {}): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries({ next: '/files?x=1', termsVersion: TERMS_VERSION, terms: 'accepted', ...values })) {
    data.set(name, value);
  }
  return data;
}

const submit = (data: FormData) => acceptTermsAction(INITIAL_ACCEPT_TERMS_FORM, data);

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
  revalidatePath.mockClear();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('the acceptance page (Story 10.2)', () => {
  it('shows the date, both links, the box, and the ways out, and keeps where the visitor was going', async () => {
    await withBackend({ 'GET /api/v1/me': me(false) });
    const html = renderToStaticMarkup(await page('/files?x=1'));
    expect(html).toContain('Versão de 11 de dezembro de 2026.');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('href="/account"');
    expect(html).toContain('>Sair<');
    expect(html).toContain('name="next" value="/files?x=1"');
    expect(html).toContain(`name="termsVersion" value="${TERMS_VERSION}"`);
    expect(html).not.toContain('data-testid="sidebar"');
    expect((await generateMetadata()).title).toBeTruthy();
  });

  it('goes on when the account already accepted, or the backend is older and does not say', async () => {
    for (const accepted of [true, undefined]) {
      await withBackend({ 'GET /api/v1/me': me(accepted) });
      expect(await redirectOf(() => page('/files?x=1'))).toBe('/files?x=1');
      expect(await redirectOf(() => page('//evil.example/x'))).toBe('/questions');
      expect(await redirectOf(() => page())).toBe('/questions');
    }
  });

  it('refused for the request rate: says how long to wait, and goes nowhere', async () => {
    await withBackend({ 'GET /api/v1/me': problem(429, 'limit.request_rate', { retryAfterSeconds: 7 }) });
    const html = renderToStaticMarkup(await page('/files'));
    expect(html).toContain('Tente de novo em 7 segundos.');
    expect(html).not.toContain('type="checkbox"');
  });

  it('without a session, with an ended one and with one to renew: as any signed-in page, then back', async () => {
    const back = encodeURIComponent('/accept-terms?next=%2Ffiles');
    await withBackend({ 'GET /api/v1/me': problem(401, 'session.required') });
    expect(await redirectOf(() => page('/files'))).toBe(`/sign-in/ended?next=${back}`);
    await withBackend({ 'GET /api/v1/me': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => page('/files'))).toBe(`/session/renew?next=${back}`);
    await withBackend({ 'GET /api/v1/me': problem(503, 'server.unavailable') });
    expect(await redirectOf(() => page('/files'))).toBe('/sign-in');
    cookieJar = {};
    const server = await withBackend({});
    expect(await redirectOf(() => page('/files'))).toBe(`/sign-in/return?next=${back}`);
    expect(server.calls).toEqual([]);
  });
});

describe('"Aceitar e continuar" (Story 10.2)', () => {
  it('sends the version shown, then goes on with the layouts built again', async () => {
    const server = await withBackend({ 'POST /api/v1/account/terms': { status: 204 } });
    expect(await redirectOf(() => submit(form()))).toBe('/files?x=1');
    expect(server.calls.map((call) => [call.headers['x-session-token'], JSON.parse(call.body)])).toEqual([
      [SESSION, { termsAccepted: true, termsVersion: TERMS_VERSION }],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(await redirectOf(() => submit(form({ next: 'https://evil.example/' })))).toBe('/questions');
  });

  it('unticked: the text under the box', async () => {
    const server = await withBackend({ 'POST /api/v1/account/terms': problem(400, 'request.terms_required') });
    const data = form();
    data.delete('terms');
    expect(await submit(data)).toEqual({
      termsAccepted: false,
      termsVersion: TERMS_VERSION,
      error: 'Aceite os termos de uso e o aviso de privacidade para continuar.',
      field: 'terms',
    });
    expect(JSON.parse(server.calls[0]!.body)).toMatchObject({ termsAccepted: false });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('an old page: the text under the box, unticked, at the current version', async () => {
    const server = await withBackend({ 'POST /api/v1/account/terms': problem(409, 'request.terms_outdated') });
    expect(await submit(form({ termsVersion: '2026-01-01' }))).toMatchObject({ termsAccepted: false, termsVersion: TERMS_VERSION, field: 'terms' });
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ termsAccepted: true, termsVersion: '2026-01-01' });
  });

  it('any other failure above the form, the tick kept', async () => {
    await withBackend({ 'POST /api/v1/account/terms': problem(503, 'server.unavailable') });
    const state = await submit(form());
    expect(state).toMatchObject({ termsAccepted: true, termsVersion: TERMS_VERSION, field: null });
    expect(state.error).toMatch(/indisponível/);
  });

  it('a session that is missing, ended or due comes back to the question', async () => {
    const back = encodeURIComponent(`/accept-terms?next=${encodeURIComponent('/files?x=1')}`);
    await withBackend({ 'POST /api/v1/account/terms': problem(401, 'session.required') });
    expect(await redirectOf(() => submit(form()))).toBe(`/sign-in/ended?next=${back}`);
    await withBackend({ 'POST /api/v1/account/terms': problem(401, 'session.renewal_required') });
    expect(await redirectOf(() => submit(form()))).toBe(`/session/renew?next=${back}`);
    cookieJar = {};
    expect(await redirectOf(() => submit(form()))).toBe(`/sign-in/return?next=${back}`);
  });
});
