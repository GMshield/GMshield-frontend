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
// The GET form as the plain form it is without JavaScript.
vi.mock('next/form', async () => {
  const { createElement } = await import('react');
  return { default: (props: Record<string, unknown>) => createElement('form', props) };
});

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { NextRequest } = await import('next/server');
const { default: SignedInLayout } = await import('@/app/(signed-in)/layout');
const { default: AccountsPage } = await import('@/app/(signed-in)/administration/accounts/page');
const { default: LimitsPage } = await import('@/app/(signed-in)/administration/limits/page');
const { default: ServerPage } = await import('@/app/(signed-in)/administration/server/page');
const { default: AuditPage } = await import('@/app/(signed-in)/administration/audit/page');
const { GET } = await import('@/app/api/v1/spending/route');
const { ceilingPercent } = await import('@/limits');
const { startScripted } = await import('./support/servers');

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const SPENDING = 'GET /api/v1/spending';
const SERVER = 'GET /api/v1/administration/server';
const ok = (body: unknown) => ({ status: 200, body });
const refusal = (status: number, code: string, params: Record<string, unknown> = {}) => ({ status, body: { status, category: code.split('.')[0], code, params, traceId: 't' } });
const ME = ok({ id: '01890a5d-ac96-774b-bcce-b302099a8057', username: 'Mestre_Ana', administrator: true });
const server = (costNanos: string, spendingCeiling: number | null, spendingLevel: string) =>
  ok({ jobs: { waiting: 0, running: 0, failed: 0 }, disk: null, memory: null, costNanos, spendingCeiling, spendingLevel });
const WARNED = server('42000000000', 5000, 'warning');
const REACHED = server('50100000000', 5000, 'reached');
const NAMES = ['file_size', 'storage', 'pages', 'questions', 'limit_count', 'limit_window', 'upload_count', 'upload_window', 'rate_count', 'rate_window', 'spending_ceiling'];
const PAGES = {
  'GET /api/v1/me': ME,
  'GET /api/v1/administration/accounts?limit=10': ok({ items: [], total: 0 }),
  'GET /api/v1/administration/audit?limit=10': ok({ items: [], total: 0 }),
  'GET /api/v1/administration/settings': ok({ settings: NAMES.map((name) => ({ name, value: 60, defaultValue: 60, version: 0 })) }),
};

let backend: Awaited<ReturnType<typeof startScripted>> | undefined;
async function scripted(routes: Parameters<typeof startScripted>[0]) {
  await backend?.close();
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', 'test');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  return backend;
}

const plain = (text: string) => text.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
/** The lines with the status, as text: the status word, then the message. */
const lines = (html: string) => [...html.matchAll(/<div[^>]* data-status="warning">(.*?)<\/div>/g)].map((line) => plain(line[1]!));
const tabs: Record<string, () => Promise<string>> = {
  accounts: async () => renderToStaticMarkup(await AccountsPage({ searchParams: Promise.resolve({}) })),
  limits: async () => renderToStaticMarkup(await LimitsPage()),
  server: async () => renderToStaticMarkup(await ServerPage()),
  audit: async () => renderToStaticMarkup(await AuditPage({ searchParams: Promise.resolve({}) })),
};
const card = async () => plain([...(await tabs.server!()).matchAll(/<section[^>]*>(.*?)<\/section>/g)].at(-1)![1]!);

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('the spending card of the Server tab (Story 9.10)', () => {
  it('says the cost and always the ceiling: its value, percent and level in words, or that none is set', async () => {
    for (const [reply, pt, en] of [
      [server('2345678901', null, 'none'), 'Gasto com IA Este mês US$ 2,35 Teto sem teto', 'AI spending This month $2.35 Ceiling no ceiling'],
      [server('10000000000', 5000, 'normal'), 'Gasto com IA Este mês US$ 10,00 Teto US$ 50,00 Usado do teto 20% Situação Abaixo de 80% do teto', 'AI spending This month $10.00 Ceiling $50.00 Used of the ceiling 20% Status Under 80% of the ceiling'],
      [WARNED, 'Gasto com IA Este mês US$ 42,00 Teto US$ 50,00 Usado do teto 84% Situação A partir de 80% do teto', 'AI spending This month $42.00 Ceiling $50.00 Used of the ceiling 84% Status 80% of the ceiling or more'],
      [REACHED, 'Gasto com IA Este mês US$ 50,10 Teto US$ 50,00 Usado do teto 100% Situação Teto atingido', 'AI spending This month $50.10 Ceiling $50.00 Used of the ceiling 100% Status Ceiling reached'],
    ] as const) {
      await scripted({ ...PAGES, [SERVER]: reply });
      delete cookieJar['__Host-gmshield-lang'];
      expect(await card()).toBe(pt);
      cookieJar['__Host-gmshield-lang'] = 'en';
      expect(await card()).toBe(en);
    }
  });

  it('a cost, a ceiling or a level that makes no sense says it could not be read', async () => {
    for (const reply of [server('-1', 5000, 'normal'), server('1', 0, 'normal'), server('1', 5000, 'later_level')]) {
      await scripted({ ...PAGES, [SERVER]: reply });
      expect(await card()).toBe('Gasto com IA Não foi possível ler este dado agora.');
    }
  });

  it('the percent is cut, never rounded up to 100, and holds the largest values', () => {
    const percent = (nanos: string, cents: number) => ceilingPercent(nanos, cents, 'pt-BR');
    expect([percent('0', 1), percent('7999999', 1), percent('8000000', 1), percent('9999999', 1), percent('10000000', 1)]).toEqual(['0%', '79%', '80%', '99%', '100%']);
    expect(percent('999999999999999', 100_000_000)).toBe('99%');
    expect(percent('9223372036854775807', 1)).toBe('92.233.720.368.547%');
    expect([percent('x', 1), percent('1', 0), percent('1', 1.5)]).toEqual([null, null, null]);
  });
});

describe('the warning of the Administration tabs (Story 9.10)', () => {
  it('every tab says the cost and the ceiling from 80%, in words', async () => {
    for (const [reply, pt, en] of [
      [WARNED, 'Atenção O gasto com IA deste mês chegou a 84% do teto: US$ 42,00 de US$ 50,00.', "Warning This month's AI spending has reached 84% of its ceiling: $42.00 of $50.00."],
      [REACHED, 'Atenção O gasto com IA deste mês atingiu o teto: US$ 50,10 de US$ 50,00 (100%).', "Warning This month's AI spending has reached its ceiling: $50.10 of $50.00 (100%)."],
    ] as const) {
      await scripted({ ...PAGES, [SERVER]: reply });
      for (const [tab, html] of Object.entries(tabs)) {
        delete cookieJar['__Host-gmshield-lang'];
        expect(lines(await html()), tab).toEqual([pt]);
        cookieJar['__Host-gmshield-lang'] = 'en';
        expect(lines(await html()), tab).toEqual([en]);
      }
    }
  });

  it('no tab says it under 80% or without a ceiling', async () => {
    for (const reply of [server('1', null, 'none'), server('1', 5000, 'normal')]) {
      await scripted({ ...PAGES, [SERVER]: reply });
      for (const [tab, html] of Object.entries(tabs)) {
        expect(lines(await html()), tab).toEqual([]);
      }
    }
  });

  it('when it cannot be read the other tabs show without it', async () => {
    for (const reply of [refusal(500, 'server.unexpected'), refusal(404, 'request.not_found'), refusal(429, 'limit.request_rate', { retryAfterSeconds: 1 })]) {
      await scripted({ ...PAGES, [SERVER]: reply });
      for (const tab of ['accounts', 'limits', 'audit']) {
        const html = await tabs[tab]!();
        expect(lines(html), tab).toEqual([]);
        expect(html).toContain('>Administração</h1>');
        expect(html).not.toContain('data-status="danger"');
      }
    }
  });
});

describe('the notice in the layout (Story 9.10)', () => {
  const NOTICE = 'Atenção O teto de gasto com IA deste mês foi atingido: todas as contas usam o modelo leve até 31 de dez., 21:00 (horário de Brasília), ou até o teto aumentar.';
  const layout = async () => renderToStaticMarkup(await SignedInLayout({ children: createElement('p', null, 'página') }));

  it('every account sees it while the ceiling is reached, with no amount', async () => {
    for (const administrator of [true, false]) {
      const me = ok({ id: '01890a5d-ac96-774b-bcce-b302099a8057', username: 'Mestre_Ana', administrator });
      const asked = await scripted({ 'GET /api/v1/me': me, [SPENDING]: ok({ ceilingReachedUntil: '2027-01-01T00:00:00Z' }) });
      const html = await layout();
      expect(lines(html)).toEqual([NOTICE]);
      expect(html).toContain('aria-label="Dispensar aviso"');
      expect(lines(html)[0]).not.toMatch(/US\$/);
      expect(asked.calls.find((call) => call.url === '/api/v1/spending')!.headers['x-session-token']).toBe(SESSION);
      expect(asked.calls.some((call) => call.url.includes('administration'))).toBe(false);
    }
  });

  it('shows none when it is not reached or cannot be read, and the page shows', async () => {
    for (const reply of [ok({ ceilingReachedUntil: null }), ok({}), refusal(500, 'server.unexpected'), refusal(401, 'session.required'), refusal(429, 'limit.request_rate', { retryAfterSeconds: 1 })]) {
      await scripted({ 'GET /api/v1/me': ME, [SPENDING]: reply });
      const html = await layout();
      expect(lines(html)).toEqual([]);
      expect(html).toContain('<p>página</p>');
    }
  });
});

describe('the spending relay (Story 9.10)', () => {
  const read = (headers: Record<string, string>) => GET(new NextRequest('http://gm.test/api/v1/spending', { headers: { host: 'gm.test', ...headers } }));
  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;

  it('answers what the backend does, never stored', async () => {
    const asked = await scripted({ [SPENDING]: ok({ ceilingReachedUntil: '2027-01-01T00:00:00Z' }) });
    const answer = await read({ 'sec-fetch-site': 'same-origin', cookie });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ ceilingReachedUntil: '2027-01-01T00:00:00Z' });
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(asked.calls[0]!.headers['x-session-token']).toBe(SESSION);
  });

  it('refuses another origin and no session without asking the backend, and passes a refusal on', async () => {
    const asked = await scripted({ [SPENDING]: refusal(500, 'server.unexpected') });
    const foreign = await read({ origin: 'http://evil.test', cookie });
    expect([foreign.status, (await foreign.json()).code]).toEqual([403, 'request.cross_origin']);
    const signedOut = await read({ origin: 'http://gm.test' });
    expect([signedOut.status, (await signedOut.json()).code]).toEqual([401, 'session.required']);
    expect(asked.calls).toEqual([]);
    const failed = await read({ 'sec-fetch-site': 'same-origin', cookie });
    expect([failed.status, failed.headers.get('cache-control')]).toEqual([500, 'no-store']);
  });
});
