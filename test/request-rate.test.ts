import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Story 9.4: every call made for a visitor carries the visitor's address, and a refusal for the request rate is waited
// out or said in seconds, never taken for an ended session.
let cookieJar: Record<string, string> = {};
let incoming: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers(incoming),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: () => undefined,
  }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

// Outside a server render React's `cache` remembers nothing; here it remembers per test, as it does per request. Only
// functions without arguments are remembered: the request's one deadline is one.
const remembered = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: (make: (...args: unknown[]) => unknown) => (...args: unknown[]) => {
    if (args.length > 0) {
      return make(...args);
    }
    if (!remembered.has(make)) {
      remembered.set(make, make());
    }
    return remembered.get(make);
  },
}));

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { default: SignedInLayout } = await import('@/app/(signed-in)/layout');
const { default: SignInPage } = await import('@/app/sign-in/page');
const { GET: renewRoute } = await import('@/app/session/renew/route');
const { homeWithProblem } = await import('@/app/sign-in/notice');
const { errorText } = await import('@/messages');
const { proxy } = await import('@/proxy');
const { RequestRateError, rateSeconds, rateWaitOf, rateWaitOfError } = await import('@/request-rate');
const { currentAccount } = await import('@/server/accounts');
const { relayDataExport } = await import('@/server/backend/data-export-relay');
const { relayExport } = await import('@/server/backend/export-relay');
const { relayOriginal } = await import('@/server/backend/original-relay');
const { relayPicture } = await import('@/server/backend/picture-relay');
const { relayUpload } = await import('@/server/backend/upload-relay');
const { relayTurnEvents } = await import('@/server/conversations');
const { SIGNED_IN_SECTIONS, WAIT_BUDGET_MS, pageReadOf, waitedFor } = await import('@/server/request-rate');
const { captureOutput } = await import('./support/capture');
const { startScripted, startStandIn } = await import('./support/servers');
const { createStandInServer, requestRate, loadContract } = await import('../stand-in-backend/server.mjs');
const { CONTRACT_PATH } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const CREDENTIAL = 'configured-service-credential-0123456789';
const ID = '0190a0b0-0000-7000-8000-000000000005';
const ADDRESS = '203.0.113.9';
const ADDRESS_HEADER = 'cf-connecting-ip';
const COOKIE = '__Host-gmshield-session';

const refusal = (seconds = 7) => ({
  status: 429,
  contentType: 'application/problem+json',
  headers: { 'Retry-After': String(seconds) },
  body: { type: 'x', title: 'x', status: 429, category: 'limit', code: 'limit.request_rate', params: { limit: 'request_rate', retryAfterSeconds: seconds }, traceId: 't' },
});
const questions = {
  status: 429,
  body: { status: 429, category: 'limit', code: 'limit.questions', params: { limit: 'questions', retryAfterSeconds: 3600 }, traceId: 't' },
};

let backend: Scripted | undefined;
async function useBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  vi.stubEnv('GMSHIELD_CLIENT_ADDRESS_HEADER', ADDRESS_HEADER);
  return backend;
}

beforeEach(() => {
  remembered.clear();
  cookieJar = { [COOKIE]: `${SESSION}.9999999999` };
  incoming = {};
});
afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the visitor address on every call (Story 9.4)', () => {
  const visitor = () => new Headers({ [ADDRESS_HEADER]: ADDRESS, 'x-client-address': '198.51.100.1' });
  const signal = new AbortController().signal;
  const relays: [string, (baseUrl: string) => Promise<Response>][] = [
    ['upload', (baseUrl) => relayUpload({ method: 'HEAD', headers: visitor(), body: null, signal, sessionCookie: undefined, sameOrigin: true }, [ID], { baseUrl })],
    ['picture', (baseUrl) => relayPicture({ headers: visitor(), signal, sessionCookie: undefined, ground: null }, ID, '1', { baseUrl })],
    ['original', (baseUrl) => relayOriginal({ headers: visitor(), signal, sessionCookie: undefined }, ID, { baseUrl })],
    ['export', (baseUrl) => relayExport({ headers: visitor(), signal, sessionCookie: undefined, ids: ID, format: 'markdown', language: 'en' }, ID, { baseUrl })],
    ['data export', (baseUrl) => relayDataExport({ headers: visitor(), signal, sessionCookie: undefined }, ID, { baseUrl })],
    ['event stream', (baseUrl) => relayTurnEvents({ headers: visitor(), signal, sessionToken: SESSION, sameOrigin: true }, ID, { baseUrl })],
  ];

  it.each(relays)('the %s relay sends it, from the named header only', async (_name, relay) => {
    const server = await useBackend({});
    captureOutput();
    await relay(server.url);
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0]!.headers['x-client-address']).toBe(ADDRESS);
  });

  it.each(relays)('the %s relay sends none when no header is named', async (_name, relay) => {
    const server = await useBackend({});
    vi.stubEnv('GMSHIELD_CLIENT_ADDRESS_HEADER', '');
    captureOutput();
    await relay(server.url);
    expect(server.calls[0]!.headers['x-client-address']).toBeUndefined();
  });

  type Route = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;
  const CHECK = { name: 'n', recordType: 'rule', fields: [] };
  /** Every JSON route that passes the visitor's options on, by its folder, with each method it answers and a body it takes. */
  const jsonRoutes: [folder: string, methods: Record<string, unknown>][] = [
    ['balance-checks/[id]', { GET: undefined }],
    ['campaigns/[id]/balance-checks', { POST: CHECK }],
    ['campaigns/[id]/rule-checks', { POST: CHECK }],
    ['campaigns/[id]/searches', { POST: { query: 'q' } }],
    ['campaigns/[id]/shields/[shieldId]/rolls', { POST: { key: ID, formula: '1d6', results: [3], rolledAt: '2026-12-03T12:00:00Z' }, GET: undefined, DELETE: undefined }],
    ['campaigns/[id]/sources/[versionId]/pages/[page]', { GET: undefined }],
    ['campaigns/[id]/turns', { POST: { question: 'q' } }],
    ['conversations/current', { GET: undefined }],
    ['incident-notice', { GET: undefined }],
    ['rule-checks/[id]', { GET: undefined }],
    ['saved-answers', { GET: undefined }],
    ['searches/[id]', { GET: undefined }],
    ['spending', { GET: undefined }],
    ['systems/[id]/records/[recordId]/pages/[page]', { GET: undefined }],
    ['turns/[id]/artifact', { POST: { name: 'n', recordType: 'rule' } }],
    ['turns/[id]/bookmark', { PUT: undefined, DELETE: undefined }],
    ['turns/[id]/dismissal', { PUT: undefined, DELETE: undefined }],
    ['turns/[id]/references/[number]/pages/[page]', { GET: undefined }],
    ['turns/[id]/save-decline', { PUT: undefined, DELETE: undefined }],
    ['turns/[id]/stop', { POST: undefined }],
  ];
  const API = fileURLToPath(new URL('../src/app/api/v1', import.meta.url));

  it('every JSON route that passes the options on is in the table, with every method it answers', () => {
    const found = readdirSync(API, { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('route.ts'))
      .map((path) => [path.replace(/\/route\.ts$/, ''), readFileSync(`${API}/${path}`, 'utf8')] as const)
      .filter(([, source]) => /callOptions|check-relay/.test(source))
      .map(([folder, source]) => [folder, [...source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map((match) => match[1]).sort()])
      .sort(([x], [y]) => String(x).localeCompare(String(y)));
    const table = jsonRoutes.map(([folder, methods]) => [folder, Object.keys(methods).sort()]).sort(([x], [y]) => String(x).localeCompare(String(y)));
    expect(table).toEqual(found);
  });

  it.each(jsonRoutes.flatMap(([folder, methods]) => Object.entries(methods).map(([method, body]) => ({ method, folder, body }))))(
    'the JSON route $method $folder sends it',
    async ({ method, folder, body }) => {
      const server = await useBackend({});
      captureOutput();
      const route = ((await import(`${API}/${folder}/route.ts`)) as Record<string, Route>)[method]!;
      const params = Object.fromEntries([...folder.matchAll(/\[(\w+)\]/g)].map(([, name]) => [name, name === 'page' || name === 'number' ? '1' : ID]));
      await route(
        new NextRequest(`http://127.0.0.1:3000/api/v1/${folder}`, {
          method,
          headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin', cookie: `${COOKIE}=${SESSION}.9999999999`, [ADDRESS_HEADER]: ADDRESS },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        { params: Promise.resolve(params as never) },
      );
      expect(server.calls).toHaveLength(1);
      expect(server.calls[0]!.headers['x-client-address']).toBe(ADDRESS);
    },
  );

  it("the proxy's renewal sends it, and a refused renewal leaves the session as it is", async () => {
    const server = await useBackend({ 'POST /api/v1/session/renewal': refusal() });
    captureOutput();
    const response = await proxy(
      new NextRequest('http://127.0.0.1:3000/files', { headers: { host: '127.0.0.1:3000', cookie: `${COOKIE}=${SESSION}.1`, [ADDRESS_HEADER]: ADDRESS } }),
    );
    expect(server.calls[0]!.headers['x-client-address']).toBe(ADDRESS);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.getSetCookie().join()).not.toContain(COOKIE);
  });

  it('a page read sends it', async () => {
    const server = await useBackend({ 'GET /api/v1/me': { status: 200, body: { id: ID, username: 'Ana' } } });
    incoming = { [ADDRESS_HEADER]: ADDRESS };
    captureOutput();
    await currentAccount(SESSION);
    expect(server.calls[0]!.headers['x-client-address']).toBe(ADDRESS);
  });

  it.each(relays.filter(([name]) => name !== 'event stream'))('the %s relay passes on Retry-After', async (_name, relay) => {
    const server = await useBackend({
      [`HEAD /api/v1/uploads/${ID}`]: refusal(),
      [`GET /api/v1/materials/${ID}/pages/1/picture`]: refusal(),
      [`GET /api/v1/materials/${ID}/original`]: refusal(),
      [`GET /api/v1/account/exports/${ID}/file`]: refusal(),
      [`GET /api/v1/campaigns/${ID}/artifacts/export?ids=${ID}&format=markdown&language=en`]: refusal(),
    });
    captureOutput();
    const answer = await relay(server.url);
    expect(answer.status).toBe(429);
    expect(answer.headers.get('retry-after')).toBe('7');
  });
});

describe('the refusal in words (Story 9.4)', () => {
  it('says whole seconds in both languages, for this code only', () => {
    expect(errorText(refusal(7).body, 'pt-BR')).toBe('Muitas requisições. Tente de novo em 7 segundos.');
    expect(errorText(refusal(1).body, 'pt-BR')).toBe('Muitas requisições. Tente de novo em 1 segundo.');
    expect(errorText(refusal(7).body, 'en')).toBe('Too many requests. Try again in 7 seconds.');
    expect(errorText({ status: 429, category: 'request', code: 'request.too_many_attempts', params: { retryAfterSeconds: 7 } }, 'pt-BR')).toContain('1 minuto');
    expect(errorText(questions.body, 'pt-BR')).not.toContain('segundo');
  });

  it('reads the wait of its own refusal only, between 1 and 10 seconds', () => {
    expect(rateWaitOf(refusal(4).body)).toBe(4);
    expect(rateWaitOf(questions.body)).toBeNull();
    expect(rateWaitOf(null)).toBeNull();
    expect([0.2, '3', 99, 0, -1, 'x', '', null, undefined, Number.NaN].map(rateSeconds)).toEqual([1, 3, 10, 10, 10, 10, 10, 10, 10, 10]);
  });

  it('crosses to error.tsx in the digest, and no other error does', () => {
    expect(rateWaitOfError(new RequestRateError(6))).toBe(6);
    expect(rateWaitOfError({ digest: '1234' })).toBeNull();
    expect(rateWaitOfError(new Error('x'))).toBeNull();
    expect(rateWaitOfError(null)).toBeNull();
  });
});

describe("a page's refused call (Story 9.4)", () => {
  it('knows every folder of the signed-in pages', () => {
    const folder = fileURLToPath(new URL('../src/app/(signed-in)', import.meta.url));
    const sections = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    expect([...SIGNED_IN_SECTIONS].sort()).toEqual(sections);
  });

  it('tells a router fetch from a document, and neither from an action, a relay or another page', () => {
    const of = (headers: Record<string, string>) => pageReadOf(new Headers(headers));
    expect(of({ 'x-gmshield-path': '/files?x=1' })).toBe('document');
    expect(of({ 'x-gmshield-path': '/files/1', 'sec-fetch-dest': 'empty' })).toBe('router');
    expect(of({ 'x-gmshield-path': '/files', 'content-type': 'multipart/form-data' })).toBeNull();
    expect(of({ 'x-gmshield-path': '/files', 'next-action': 'a' })).toBeNull();
    expect(of({ 'x-gmshield-path': '/' })).toBeNull();
    expect(of({ 'x-gmshield-path': '/sign-up' })).toBeNull();
    expect(of({})).toBeNull();
    expect(pageReadOf(null)).toBeNull();
  });

  it('a document says the wait at once; an action gets the refusal; another limit is not touched', async () => {
    const server = await useBackend({ 'GET /api/v1/me': refusal(5) });
    captureOutput();
    incoming = { 'x-gmshield-path': '/files' };
    await expect(currentAccount(SESSION)).rejects.toMatchObject({ name: 'RequestRateError', seconds: 5 });
    incoming = { 'x-gmshield-path': '/files', 'next-action': 'a' };
    expect(await currentAccount(SESSION)).toMatchObject({ ok: false, status: 429 });
    expect(server.calls).toHaveLength(2);
    await backend!.close();
    await useBackend({ 'GET /api/v1/me': questions });
    incoming = { 'x-gmshield-path': '/files' };
    expect(await currentAccount(SESSION)).toMatchObject({ ok: false, status: 429, problem: { code: 'limit.questions' } });
  });

  it('a router fetch waits as told and is sent again', async () => {
    const routes: Record<string, { status: number; body: unknown }> = { 'GET /api/v1/me': refusal(1) };
    const server = await useBackend(routes);
    captureOutput();
    incoming = { 'x-gmshield-path': '/files', 'sec-fetch-dest': 'empty' };
    const started = Date.now();
    setTimeout(() => (routes['GET /api/v1/me'] = { status: 200, body: { id: ID, username: 'Ana' } }), 400);
    expect(await currentAccount(SESSION)).toMatchObject({ ok: true });
    expect(Date.now() - started).toBeGreaterThanOrEqual(990);
    expect(server.calls).toHaveLength(2);
  });

  it('a router fetch refused every time ends in the error, all the calls of a request sharing one deadline', async () => {
    await useBackend({});
    captureOutput();
    incoming = { 'x-gmshield-path': '/files', 'sec-fetch-dest': 'empty' };
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const { body } = refusal(5);
    vi.stubGlobal('fetch', async () => Response.json(body, { status: 429, headers: { 'Content-Type': 'application/problem+json' } }));
    try {
      const started = Date.now();
      const ends: number[] = [];
      const read = () =>
        currentAccount(SESSION).then(
          () => ends.push(-1),
          (error: unknown) => {
            expect(error).toBeInstanceOf(RequestRateError);
            ends.push(Date.now() - started);
          },
        );
      const first = read();
      await vi.advanceTimersByTimeAsync(8_000);
      // Eight seconds in, a wait of five no longer fits the request's twelve: a deadline of its own would wait to 18 s.
      const second = read();
      await vi.advanceTimersByTimeAsync(30_000);
      await Promise.all([first, second]);
      expect(ends).toEqual([8_000, 10_000]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('waits no longer than the time given to the request', async () => {
    vi.useFakeTimers();
    const deadline = { at: Date.now() + WAIT_BUDGET_MS };
    const first = waitedFor(10, deadline);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await first).toBe(true);
    expect(await waitedFor(10, deadline)).toBe(false);
  });
});

describe('the session is kept (Story 9.4)', () => {
  it('a refused layout says the seconds, offers to try again and never redirects', async () => {
    await useBackend({ 'GET /api/v1/me': refusal(7) });
    captureOutput();
    incoming = { 'x-gmshield-path': '/files' };
    const html = renderToStaticMarkup(await SignedInLayout({ children: createElement('p', null, 'page') as never }));
    expect(html).toContain('Muitas requisições. Tente de novo em 7 segundos.');
    expect(html).toContain('Tentar de novo');
    expect(html).not.toContain('<p>page</p>');
  });

  it('a layout rebuilt by a Server Action and refused does not redirect either', async () => {
    const server = await useBackend({ 'GET /api/v1/me': refusal(7) });
    captureOutput();
    incoming = { 'x-gmshield-path': '/files', 'next-action': 'a' };
    const html = renderToStaticMarkup(await SignedInLayout({ children: createElement('p', null, 'page') as never }));
    expect(html).toContain('Muitas requisições. Tente de novo em 7 segundos.');
    expect(html).not.toContain('<p>page</p>');
    expect(server.calls.filter((call) => call.url === '/api/v1/me')).toHaveLength(1);
  });

  it('"/sign-in" refused shows the same and no sign-in', async () => {
    await useBackend({ 'GET /api/v1/me': refusal(7) });
    captureOutput();
    incoming = { 'x-gmshield-path': '/sign-in' };
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('Muitas requisições. Tente de novo em 7 segundos.');
    expect(html).toContain('Tentar de novo');
    expect(html).not.toContain('/sign-in/google');
  });

  it('a refused renewal answers 429 with a link to try again, the path encoded and the cookie untouched', async () => {
    await useBackend({ 'POST /api/v1/session/renewal': refusal(7) });
    captureOutput();
    const next = '/files?q="><script>';
    const response = await renewRoute(
      new NextRequest(`http://127.0.0.1:3000/session/renew?next=${encodeURIComponent(next)}`, { headers: { cookie: `${COOKIE}=${SESSION}.1` } }),
    );
    const html = await response.text();
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('7');
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(html).toContain('Muitas requisições. Tente de novo em 7 segundos.');
    expect(html).not.toContain('<script>');
  });

  it('a refused sign-in comes back with its wait', () => {
    expect(homeWithProblem(refusal(7).body)).toMatch(/limit\.request_rate&wait=7$/);
    expect(homeWithProblem({ status: 503, category: 'server', code: 'server.unavailable' })).not.toContain('wait');
  });

  it('the sign-in screen says the wait', async () => {
    await useBackend({});
    cookieJar = {};
    captureOutput();
    const address = new URL(homeWithProblem(refusal(7).body), 'http://x');
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve(Object.fromEntries(address.searchParams)) }));
    expect(html).toContain('Muitas requisições. Tente de novo em 7 segundos.');
  });
});

describe('the answer stream (Story 9.4)', () => {
  const open = (baseUrl: string) =>
    relayTurnEvents({ headers: new Headers(), signal: new AbortController().signal, sessionToken: SESSION, sameOrigin: true }, ID, { baseUrl });

  it('refused for the rate, tells the browser when to open it again', async () => {
    const server = await useBackend({ [`GET /api/v1/turns/${ID}/events`]: refusal(6) });
    captureOutput();
    const answer = await open(server.url);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toContain('text/event-stream');
    expect(await answer.text()).toBe('retry: 6000\n\n');
  });

  it('refused for another limit, goes back as it is', async () => {
    const server = await useBackend({ [`GET /api/v1/turns/${ID}/events`]: questions });
    captureOutput();
    const answer = await open(server.url);
    expect(answer.status).toBe(429);
    expect(await answer.json()).toMatchObject({ code: 'limit.questions' });
  });
});

describe("the stand-in's switch (Story 9.4)", () => {
  it('refuses above the number, never the version, and nothing when unset', async () => {
    vi.useFakeTimers({ now: 1_000_000_000_000, toFake: ['Date'] });
    const rate = requestRate(1);
    expect(rate('/api/v1/me', 't')).toBeNull();
    expect(rate('/api/v1/me', 't')).toMatchObject({ status: 429, body: { code: 'limit.request_rate', params: { retryAfterSeconds: 10 } } });
    expect(rate('/api/v1/version', 't')).toBeNull();
    vi.setSystemTime(1_000_000_010_000);
    expect(rate('/api/v1/me', 't')).toBeNull();
    expect(requestRate(null)('/api/v1/me', 't')).toBeNull();
  });

  it('answers the refusal over HTTP', async () => {
    const server = createStandInServer(loadContract(CONTRACT_PATH), { quiet: true, ratePerStep: 0 });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as import('node:net').AddressInfo;
    const answer = await fetch(`http://127.0.0.1:${port}/api/v1/me`);
    expect(answer.status).toBe(429);
    expect(answer.headers.get('retry-after')).toMatch(/^\d+$/);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const open = await startStandIn();
    expect((await fetch(`${open.url}/api/v1/me`)).status).toBe(200);
    await open.close();
  });
});
