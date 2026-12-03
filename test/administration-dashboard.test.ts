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

const { renderToStaticMarkup } = await import('react-dom/server');
const accountsPage = await import('@/app/(signed-in)/administration/accounts/page');
const serverPage = await import('@/app/(signed-in)/administration/server/page');
const { costText, serverSize, storedSize } = await import('@/limits');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;
const { startScripted } = await import('./support/servers');

const ACCOUNTS = 'GET /api/v1/administration/accounts?limit=10';
const SERVER = 'GET /api/v1/administration/server';
const ME_ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const me = (administrator: boolean) => ({ status: 200, body: { id: ME_ID, username: 'Mestre_Ana', administrator } });
const refusal = (status: number, code: string) => ({ status, body: { status, category: code.split('.')[0], code, params: {}, traceId: 't' } });
const account = (n: number, fields: Record<string, unknown> = {}) => ({
  id: `0190a0b0-0000-7000-8000-${String(n).padStart(12, '0')}`,
  username: `mestre_${n}`,
  tier: 'ordinary',
  state: 'active',
  createdAt: '2026-11-18T12:00:00Z',
  lastActivityAt: '2026-12-03T10:15:00Z',
  automaticBlock: null,
  storageBytes: 52_428_800,
  questions: 1234,
  costNanos: '1234567890',
  ...fields,
});
const server = {
  jobs: { waiting: 2, running: 1, failed: 3 },
  disk: { totalBytes: 107_374_182_400, usedBytes: 53_687_091_200, usedPercent: 53 },
  memory: { totalBytes: 34_359_738_368, usedBytes: 8_589_934_592 },
  costNanos: '2345678901',
  spendingCeiling: null,
  spendingLevel: 'none',
};

let backend: Awaited<ReturnType<typeof startScripted>> | undefined;

async function scripted(routes: Record<string, { status: number; body: unknown }>) {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', 'test');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  return backend;
}

async function thrownDigest(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    return String((error as { digest?: unknown }).digest ?? error);
  }
}

type Query = Record<string, string | string[]>;
const accountsHtml = async (query: Query = {}) => renderToStaticMarkup(await accountsPage.default({ searchParams: Promise.resolve(query) }));
const serverHtml = async () => renderToStaticMarkup(await serverPage.default());
const plain = (text: string) => text.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/\s+/g, ' ').trim();
const cells = (html: string) =>
  [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((row) => [...row[1]!.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((cell) => plain(cell[1]!.replace(/<dialog.*?<\/dialog>/g, ''))));
const cards = (html: string) => [...html.matchAll(/<section[^>]*>(.*?)<\/section>/g)].map((card) => plain(card[1]!));

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': 'test-session-token.9999999999' };
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('Administration dashboard (Story 9.5)', () => {
  it('an ordinary user gets the not-found page on both tabs, no title, and the backend is never asked', async () => {
    const asked = await scripted({ 'GET /api/v1/me': me(false) });
    expect(await thrownDigest(() => accountsHtml())).toContain('404');
    expect(await thrownDigest(serverHtml)).toContain('404');
    expect(await accountsPage.generateMetadata()).toEqual({});
    expect(await serverPage.generateMetadata()).toEqual({});
    expect(asked.calls.some((call) => call.url.includes('administration'))).toBe(false);
  });

  it('a refusal by the backend is the not-found page too', async () => {
    await scripted({ 'GET /api/v1/me': me(true), [ACCOUNTS]: refusal(404, 'request.not_found'), [SERVER]: refusal(404, 'request.not_found') });
    expect(await thrownDigest(() => accountsHtml())).toContain('404');
    expect(await thrownDigest(serverHtml)).toContain('404');
  });

  it('each tab is marked as the current one, under the title Administração', async () => {
    await scripted({ 'GET /api/v1/me': me(true), [ACCOUNTS]: { status: 200, body: { items: [account(1)], total: 1 } }, [SERVER]: { status: 200, body: server } });
    const current = (html: string) => /href="([^"]+)" aria-current="page"|aria-current="page"[^>]*href="([^"]+)"/.exec(html)?.slice(1).find(Boolean);
    const accounts = await accountsHtml();
    expect(accounts).toContain('>Administração</h1>');
    expect(current(accounts)).toBe('/administration/accounts');
    expect(current(await serverHtml())).toBe('/administration/server');
    for (const tab of Object.values(ptBR.administration.tabs)) {
      expect(accounts).toContain(`>${tab}</a>`);
    }
    expect(await serverPage.generateMetadata()).toEqual({ title: 'Administração' });
  });

  it('the table has one column per value, and says what is missing, in both languages', async () => {
    const items = [
      account(1),
      account(2, { tier: 'allowlisted', state: 'blocked', lastActivityAt: null, storageBytes: 0, questions: 0, costNanos: '0' }),
      account(3, { username: null, state: 'deleting', storageBytes: 10, costNanos: '1' }),
      account(4, { username: null, tier: null, state: null }),
      account(5, { tier: 'future_tier', state: 'unconfirmed' }),
      account(6, {
        state: 'blocked',
        automaticBlock: { kind: 'rate', count: 10, events: [], startedAt: '2026-12-03T09:00:00Z', endsAt: '2026-12-04T09:00:00Z' },
      }),
    ];
    await scripted({ 'GET /api/v1/me': me(true), [ACCOUNTS]: { status: 200, body: { items, total: items.length } } });
    const { menu, add, remove, block, unblock, viewBlock, delete: erase } = ptBR.administration.accounts.actions;
    // The pill, then its hidden menu.
    const [USER, ADMIN] = [[add, block, erase], [unblock, remove]].map((items) => [menu, ...items].join(' '));
    const html = await accountsHtml();
    const created = '18 de nov. de 2026, 12:00 UTC';
    const active = '3 de dez. de 2026, 10:15 UTC';
    expect(cells(html)).toEqual([
      Object.values(ptBR.administration.accounts.columns),
      ['mestre_1', 'Comum', 'Ativa', created, active, '50 MB', '1.234', 'US$ 1,23', USER],
      ['mestre_2', 'Lista de permissão', 'Bloqueada', created, '—', '0 MB', '0', 'US$ 0,00', ADMIN],
      ['Sem nome de usuário', 'Comum', 'Em exclusão', created, active, '< 0,1 MB', '1.234', '< US$ 0,01', ''],
      ['Conta ilegível', '—', '—', created, active, '50 MB', '1.234', 'US$ 1,23', ''],
      ['mestre_5', 'future_tier', 'Não confirmada', created, active, '50 MB', '1.234', 'US$ 1,23', ''],
      ['mestre_6', 'Comum', 'bloqueada (automático)', created, active, '50 MB', '1.234', 'US$ 1,23', [menu, viewBlock, unblock, erase].join(' ')],
    ]);
    expect(html).not.toMatch(/<[^>]+\sstyle=|@/);
    cookieJar['__Host-gmshield-lang'] = 'en';
    const english = cells(await accountsHtml());
    expect(english[0]).toEqual(Object.values(en.administration.accounts.columns));
    expect(english[4]!.slice(0, 3)).toEqual(['Unreadable account', '—', '—']);
    expect(english[3]!.at(-2)).toBe('< $0.01');
    expect(english[6]![2]).toBe('blocked (automatic)');
  });

  it('the filters and the page are in the address and reach the backend; what cannot be a filter is dropped', async () => {
    const items = Array.from({ length: 10 }, (_, index) => account(index + 1));
    const filtered = `${ACCOUNTS}&account=Mestre_Ana&tier=ordinary&state=blocked`;
    const asked = await scripted({
      'GET /api/v1/me': me(true),
      [filtered]: { status: 200, body: { items, total: 23 } },
      [`${ACCOUNTS}&offset=10`]: { status: 200, body: { items, total: 23 } },
      [ACCOUNTS]: { status: 200, body: { items, total: 23 } },
    });
    const last = () => asked.calls.filter((call) => call.url.includes('accounts')).map((call) => `${call.method} ${call.url}`).at(-1);
    const html = await accountsHtml({ account: ' Mestre_Ana ', tier: 'ordinary', state: 'blocked' });
    expect(last()).toBe(filtered);
    expect(html).toContain('href="/administration/accounts?account=Mestre_Ana&amp;tier=ordinary&amp;state=blocked&amp;page=2"');
    expect(html).toContain('value="Mestre_Ana"');
    expect(html).toMatch(/<option value="ordinary" selected=""/);
    expect(html).toMatch(/<option value="blocked" selected=""/);
    expect(html).toContain(ptBR.administration.clear);
    await accountsHtml({ page: '2' });
    expect(last()).toBe(`${ACCOUNTS}&offset=10`);
    for (const query of [{ account: ' ', tier: '', state: '' }, { tier: 'admin', state: 'gone' }, { tier: ['ordinary', 'allowlisted'] }]) {
      expect(await accountsHtml(query as Query)).not.toContain(ptBR.administration.clear);
      expect(last()).toBe(ACCOUNTS);
    }
  });

  it('the view cookie sets the rows asked and the spacing of the table', async () => {
    cookieJar['__Host-gmshield-view'] = 'accounts:list:compact:1:20';
    const twenty = 'GET /api/v1/administration/accounts?limit=20';
    const asked = await scripted({ 'GET /api/v1/me': me(true), [twenty]: { status: 200, body: { items: [account(1)], total: 1 } } });
    expect(await accountsHtml()).toMatch(/<table[^>]* data-density="compact"/);
    expect(asked.calls.filter((call) => call.url.includes('accounts')).map((call) => `${call.method} ${call.url}`)).toEqual([twenty]);
  });

  it('an empty list and filters that match nothing say so, and a failure says why and keeps the filters', async () => {
    const none = { status: 200, body: { items: [], total: 0 } };
    await scripted({
      'GET /api/v1/me': me(true),
      [ACCOUNTS]: none,
      [`${ACCOUNTS}&account=nobody`]: none,
      [`${ACCOUNTS}&state=blocked`]: refusal(503, 'dependency.unavailable'),
      [SERVER]: refusal(503, 'dependency.unavailable'),
    });
    expect(await accountsHtml()).toContain(ptBR.administration.accounts.empty);
    const nobody = await accountsHtml({ account: 'nobody' });
    expect(nobody).toContain(ptBR.administration.accounts.none);
    expect(nobody).toContain('href="/administration/accounts"');
    const broken = await accountsHtml({ state: 'blocked' });
    expect(broken).toContain('data-status="danger"');
    expect(broken).toMatch(/<option value="blocked" selected=""/);
    expect(await serverHtml()).toContain('data-status="danger"');
  });

  it('the server shows its jobs, disk, memory and spending', async () => {
    await scripted({ 'GET /api/v1/me': me(true), [SERVER]: { status: 200, body: server } });
    expect(cards(await serverHtml())).toEqual([
      'Processamento de materiais Esperando 2 Em andamento 1 Falharam nos últimos 7 dias 3',
      'Disco Em uso 50 GB (53%) Total 100 GB',
      'Memória Em uso 8 GB Total 32 GB',
      'Gasto com IA Este mês US$ 2,35 Teto sem teto',
    ]);
  });

  it('a disk or a memory that cannot be read says so, for that figure only', async () => {
    const unreadable = ptBR.administration.server.unreadable;
    for (const [field, at] of [['disk', 1], ['memory', 2]] as const) {
      await scripted({ 'GET /api/v1/me': me(true), [SERVER]: { status: 200, body: { ...server, [field]: null } } });
      const shown = cards(await serverHtml());
      expect(shown.map((card) => card.includes(unreadable))).toEqual([0, 1, 2, 3].map((index) => index === at));
      await backend?.close();
    }
    cookieJar['__Host-gmshield-lang'] = 'en';
    await scripted({ 'GET /api/v1/me': me(true), [SERVER]: { status: 200, body: { ...server, disk: null } } });
    expect(await serverHtml()).toContain(en.administration.server.unreadable);
  });

  it('costs have two decimals, also past what a number holds exactly, and sizes are said in their unit', () => {
    const cost = (nanos: string) => costText(nanos, 'pt-BR')?.replace(/\s/g, ' ');
    expect([cost('0'), cost('1'), cost('9999999'), cost('10000000'), cost('14999999'), cost('15000000')]).toEqual([
      'US$ 0,00', '< US$ 0,01', '< US$ 0,01', 'US$ 0,01', 'US$ 0,01', 'US$ 0,02',
    ]);
    expect(cost('9007199254740993000')).toBe('US$ 9.007.199.254,74');
    expect([cost('-1'), cost('1.5'), cost('')]).toEqual([undefined, undefined, undefined]);
    expect(serverSize(1_073_741_824 * 1.5, 'pt-BR')).toBe('1,5 GB');
    expect([storedSize(0, 'pt-BR'), storedSize(1, 'pt-BR'), storedSize(1_048_576, 'pt-BR')]).toEqual(['0 MB', '< 0,1 MB', '1 MB']);
  });
});
