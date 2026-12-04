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
const { default: AdministrationPage } = await import('@/app/(signed-in)/administration/page');
const { default: AuditLogPage, generateMetadata } = await import('@/app/(signed-in)/administration/audit/page');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;
const { startScripted } = await import('./support/servers');

const SESSION = 'test-session-token';
const ME_ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const OTHER_ID = '01890a5d-ac96-774b-bcce-b302099a8058';
const AUDIT = 'GET /api/v1/administration/audit?limit=10';
const me = (administrator: boolean) => ({ status: 200, body: { id: ME_ID, username: 'Mestre_Ana', administrator } });
const entry = (n: number, fields: Record<string, unknown> = {}) => ({
  id: `0190a0b0-0000-7000-8000-${String(n).padStart(12, '0')}`,
  at: '2026-12-02T15:30:00Z',
  action: 'account.password_changed',
  actorId: ME_ID,
  actorUsername: 'Mestre_Ana',
  accountId: ME_ID,
  accountUsername: 'Mestre_Ana',
  details: {},
  ...fields,
});

let backend: Awaited<ReturnType<typeof startScripted>> | undefined;

async function useBackend(routes: Record<string, { status: number; body: unknown }>) {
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

const html = async (query: Record<string, string | string[]> = {}) => renderToStaticMarkup(await AuditLogPage({ searchParams: Promise.resolve(query) }));
const rowsOf = (text: string) => [...text.replace(/<nav.*?<\/nav>/gs, '').matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((match) => match[1]!.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('Administration (Story 9.1)', () => {
  it('an ordinary user gets the not-found page on both addresses, no title, and the log is never asked', async () => {
    const server = await useBackend({ 'GET /api/v1/me': me(false) });
    expect(await thrownDigest(() => AdministrationPage())).toContain('404');
    expect(await thrownDigest(() => html())).toContain('404');
    expect(await generateMetadata()).toEqual({});
    expect(server.calls.some((call) => call.url.includes('administration'))).toBe(false);
  });

  it('a refusal by the backend is the not-found page too', async () => {
    await useBackend({
      'GET /api/v1/me': me(true),
      [AUDIT]: { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {}, traceId: 't' } },
    });
    expect(await thrownDigest(() => html())).toContain('404');
  });

  it('an administrator is led to the accounts (Story 9.5), and the audit log is titled as the section', async () => {
    await useBackend({ 'GET /api/v1/me': me(true) });
    expect(await thrownDigest(() => AdministrationPage())).toContain('/administration/accounts');
    expect(await generateMetadata()).toEqual({ title: ptBR.administration.title });
  });

  it('the audit log is the current tab, and the other three are linked (Story 9.5)', async () => {
    await useBackend({ 'GET /api/v1/me': me(true), [AUDIT]: { status: 200, body: { items: [entry(1)], total: 1 } } });
    const links = [...(await html()).matchAll(/<a ([^>]*href="\/administration\/(\w+)"[^>]*)>/g)].map((link) => [link[2], link[1]!.includes('aria-current="page"')]);
    expect(links).toEqual([
      ['accounts', false],
      ['limits', false],
      ['incident', false],
      ['server', false],
      ['audit', true],
    ]);
  });

  it('each row says when, what in words, who and which account, with no control to change it, in both languages', async () => {
    const items = [
      entry(1),
      entry(2, { actorId: OTHER_ID, actorUsername: null, accountId: OTHER_ID, accountUsername: null }),
      entry(3, { action: 'system.new_thing', actorId: null, actorUsername: null, accountId: null, accountUsername: null }),
      entry(4, { action: 'session.token_reused', actorId: null, actorUsername: null }),
      entry(5, { actorId: null, actorUsername: null }),
      entry(6, { action: 'account.allowlisted', actorId: null, actorUsername: null, details: { source: 'installation' } }),
      entry(7, { action: 'constructor.name' }),
    ];
    await useBackend({ 'GET /api/v1/me': me(true), [AUDIT]: { status: 200, body: { items, total: items.length } } });
    const time = '2 de dez. de 2026, 15:30 UTC · ';
    const page = await html();
    expect(rowsOf(page)).toEqual([
      `Senha alterada ${time}Quem: Mestre_Ana · Conta: Mestre_Ana`,
      `Senha alterada ${time}Quem: Conta excluída · Conta: Conta excluída`,
      `system.new_thing ${time}Quem: Sistema · Conta: —`,
      `Sessão encerrada por reúso de um token ${time}Quem: Sistema · Conta: Mestre_Ana`,
      `Senha alterada ${time}Quem: Não registrado · Conta: Mestre_Ana`,
      `Conta adicionada à lista de permissão na instalação ${time}Quem: Instalação · Conta: Mestre_Ana`,
      `constructor.name ${time}Quem: Mestre_Ana · Conta: Mestre_Ana`,
    ].map((row) => row.replace(/ {2,}/g, ' ')));
    expect(page).not.toMatch(/Excluir|Editar|<[^>]+\sstyle=/);
    cookieJar['__Host-gmshield-lang'] = 'en';
    const english = rowsOf(await html());
    expect(english[1]).toContain('Who: Deleted account · Account: Deleted account');
    expect(english[5]).toContain('Account added to the allowlist at installation');
  });

  it('an automatic block says why, until when and its last events, and no other entry has more lines (Story 9.8)', async () => {
    const first = Date.parse('2026-12-02T15:00:00Z');
    const details = { sealVersion: 3, kind: 'limit', limit: 'storage', count: 20, endsAt: first + 86_400_000, event1: first, event2: first + 60_000 };
    const items = [
      entry(1, { action: 'account.blocked_automatically', actorId: null, actorUsername: null, details }),
      entry(2, { details }),
      entry(3, { action: 'account.block_kept', details: { sealVersion: 4 } }),
    ];
    await useBackend({ 'GET /api/v1/me': me(true), [AUDIT]: { status: 200, body: { items, total: items.length } } });
    const page = await html();
    const time = '2 de dez. de 2026, 15:30 UTC';
    expect(rowsOf(page)).toEqual([
      `Conta bloqueada automaticamente ${time} · Quem: Sistema · Conta: Mestre_Ana` +
        ' A conta tentou passar dos limites 20 vezes. O último foi: armazenamento.' +
        ' Bloqueada até: 3 de dez. de 2026, 15:00 UTC' +
        ' Últimas ocorrências: 2 de dez. de 2026, 15:00 UTC ; 2 de dez. de 2026, 15:01 UTC',
      `Senha alterada ${time} · Quem: Mestre_Ana · Conta: Mestre_Ana`,
      `Bloqueio mantido sem prazo ${time} · Quem: Mestre_Ana · Conta: Mestre_Ana`,
    ]);
    expect([...page.matchAll(/<time dateTime="([^"]+)"/g)].map((found) => found[1])).toEqual([
      '2026-12-02T15:30:00Z',
      '2026-12-03T15:00:00.000Z',
      '2026-12-02T15:00:00.000Z',
      '2026-12-02T15:01:00.000Z',
      '2026-12-02T15:30:00Z',
      '2026-12-02T15:30:00Z',
    ]);
  });

  it('the filters are in the address, reach the backend and stay in the page links; what cannot be one is dropped', async () => {
    const items = Array.from({ length: 10 }, (_, index) => entry(index + 1));
    const filtered = `${AUDIT}&action=account.password_changed&account=Mestre_Ana`;
    const server = await useBackend({
      'GET /api/v1/me': me(true),
      [filtered]: { status: 200, body: { items, total: 23 } },
      [`${AUDIT}&action=system.new_thing`]: { status: 200, body: { items, total: 10 } },
      [AUDIT]: { status: 200, body: { items, total: 10 } },
    });
    const asked = () => server.calls.filter((call) => call.url.includes('audit')).map((call) => `${call.method} ${call.url}`);
    const page = await html({ action: 'account.password_changed', account: ' Mestre_Ana ' });
    expect(asked()).toEqual([filtered]);
    expect(page).toContain('href="/administration/audit?action=account.password_changed&amp;account=Mestre_Ana&amp;page=2"');
    expect(page).toContain('value="Mestre_Ana"');
    expect(page).toMatch(/<option value="account\.password_changed" selected=""/);
    expect(page).toContain(ptBR.administration.clear);

    // An action with no words is still offered while it is the filter.
    expect(await html({ action: 'system.new_thing' })).toMatch(/<option value="system\.new_thing" selected="">system\.new_thing/);
    for (const query of [{ action: '', account: ' ' }, { action: 'Not An Action' }, { action: ['a.b', 'c.d'] }]) {
      const plain = await html(query as Record<string, string | string[]>);
      expect(plain).not.toContain(ptBR.administration.clear);
      expect(asked().at(-1)).toBe(AUDIT);
    }
  });

  it('an account filter cut in the middle of a character is still well formed text', async () => {
    const server = await useBackend({ 'GET /api/v1/me': me(true), [`${AUDIT}&account=${'a'.repeat(63)}%EF%BF%BD`]: { status: 200, body: { items: [], total: 0 } } });
    expect(await html({ account: `${'a'.repeat(63)}\u{1F600}` })).toContain(ptBR.administration.none);
    expect(server.calls.filter((call) => call.url.includes('audit'))).toHaveLength(1);
  });

  it('an empty log says so; filters that match nothing say so and offer to clear them; a failure says why', async () => {
    await useBackend({
      'GET /api/v1/me': me(true),
      [AUDIT]: { status: 200, body: { items: [], total: 0 } },
      [`${AUDIT}&account=nobody`]: { status: 200, body: { items: [], total: 0 } },
      [`${AUDIT}&account=broken`]: { status: 503, body: { status: 503, category: 'dependency', code: 'dependency.unavailable', params: {}, traceId: 't' } },
    });
    const empty = await html();
    expect(empty).toContain(ptBR.administration.empty);
    expect(empty).not.toContain('<form');
    const none = await html({ account: 'nobody' });
    expect(none).toContain(ptBR.administration.none);
    expect(none).toContain('href="/administration/audit"');
    // The filters stay, so the one that failed can be changed or cleared.
    const broken = await html({ account: 'broken' });
    expect(broken).toContain('data-status="danger"');
    expect(broken).toContain('value="broken"');
    expect(broken).toContain(ptBR.administration.clear);
    cookieJar['__Host-gmshield-lang'] = 'en';
    expect(await html({ account: 'nobody' })).toContain(en.administration.none);
  });
});
