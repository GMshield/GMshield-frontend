import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
const steps: string[] = [];
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: (name: string, value: string) => {
      cookieJar[name] = value;
      steps.push(`set ${name}`);
    },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: (path: string, type: string) => steps.push(`revalidate ${path} ${type}`) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));
vi.mock('next/form', async () => {
  const { createElement } = await import('react');
  return { default: (props: Record<string, unknown>) => createElement('form', props) };
});

const { renderToStaticMarkup } = await import('react-dom/server');
const { default: AccountsPage } = await import('@/app/(signed-in)/administration/accounts/page');
const { changeAllowlistAction } = await import('@/app/(signed-in)/administration/accounts/actions');
const { actionText } = await import('@/app/(signed-in)/administration/audit/rows');
const { translator } = await import('@/messages');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;
const { startScripted } = await import('./support/servers');

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const RENEWED = 'sessionTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const ME_ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const OTHER = '0190a0b0-0000-7000-8000-000000000001';
const PATH = '/administration/accounts';
const FILTERED = `${PATH}?tier=ordinary&page=2`;
const ALLOWLIST = '/api/v1/administration/allowlist';
const RENEWAL = 'POST /api/v1/session/renewal';
const me = { status: 200, body: { id: ME_ID, username: 'Mestre_Ana', administrator: true } };
const grant = { status: 200, body: { sessionToken: RENEWED, expiresInSeconds: 600_000, renewAfterSeconds: 900, language: null, theme: null } };
const refusal = (status: number, code: string) => ({ status, body: { status, category: code.split('.')[0], code, params: {}, traceId: 't' } });

let backend: Awaited<ReturnType<typeof startScripted>> | undefined;

async function scripted(routes: Record<string, { status: number; body?: unknown }>) {
  await backend?.close();
  backend = await startScripted({ 'GET /api/v1/me': me, ...routes } as Parameters<typeof startScripted>[0]);
  vi.stubEnv('GMSHIELD_MODE', 'test');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  return backend;
}

function change(fields: Record<string, string>) {
  const data = new FormData();
  Object.entries(fields).forEach(([key, value]) => data.set(key, value));
  return changeAllowlistAction({ error: null }, data);
}

async function redirected(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    return String((error as { digest?: unknown }).digest ?? error).split(';')[2] ?? null;
  }
}

const sent = () => backend!.calls.map((call) => `${call.method} ${call.url}`);
const flashed = () => cookieJar['__Host-gmshield-flash'];

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
  steps.length = 0;
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('the allowlist (Story 9.6)', () => {
  it('adds or removes an account: the backend, the toast, the layout read again, and no redirect', async () => {
    const server = await scripted({ [`PUT ${ALLOWLIST}/${OTHER}`]: { status: 204 }, [`DELETE ${ALLOWLIST}/${OTHER}`]: { status: 204 } });
    for (const [kind, method, toast] of [
      ['add', 'PUT', 'allowlistAdded'],
      ['remove', 'DELETE', 'allowlistRemoved'],
    ] as const) {
      for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
        cookieJar['__Host-gmshield-lang'] = language;
        server.calls.length = 0;
        steps.length = 0;
        expect(await change({ id: OTHER, change: kind, path: FILTERED })).toEqual({ error: null });
        expect(sent()).toEqual(['GET /api/v1/me', `${method} ${ALLOWLIST}/${OTHER}`]);
        expect(server.calls.every((call) => call.headers['x-session-token'] === SESSION)).toBe(true);
        expect(flashed()).toBe(`success.${messages.feedback[toast]}`);
        expect(steps).toEqual(['set __Host-gmshield-flash', 'revalidate / layout']);
      }
    }
  });

  it('removing oneself renews the session here, then goes home with the toast', async () => {
    await scripted({ [`DELETE ${ALLOWLIST}/${ME_ID}`]: { status: 204 }, [RENEWAL]: grant });
    expect(await redirected(() => change({ id: ME_ID, change: 'remove', path: FILTERED }))).toBe('/');
    expect(sent().at(-1)).toBe(RENEWAL);
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    expect(flashed()).toBe(`success.${ptBR.feedback.allowlistLeft}`);
    expect(steps.at(-1)).toBe('revalidate / layout');
  });

  it('a renewal another request won still goes home; an ended session goes to the sign-in', async () => {
    await scripted({ [`DELETE ${ALLOWLIST}/${ME_ID}`]: { status: 204 }, [RENEWAL]: refusal(409, 'session.already_renewed') });
    expect(await redirected(() => change({ id: ME_ID, change: 'remove', path: PATH }))).toBe('/');
    expect(cookieJar['__Host-gmshield-session']).toContain(SESSION);
    await scripted({ [`DELETE ${ALLOWLIST}/${ME_ID}`]: { status: 204 }, [RENEWAL]: refusal(401, 'session.required') });
    expect(await redirected(() => change({ id: ME_ID, change: 'remove', path: PATH }))).toBe('/sign-in/ended?next=%2F');
  });

  it('each refusal comes back as its text, in both languages, with no toast', async () => {
    const texts = (language: 'pt-BR' | 'en') => (language === 'en' ? en : ptBR).errors;
    for (const language of ['pt-BR', 'en'] as const) {
      cookieJar['__Host-gmshield-lang'] = language;
      const errors = texts(language);
      for (const [status, code, text] of [
        [409, 'request.last_administrator', errors.codes.request.last_administrator],
        [409, 'request.account_not_eligible', errors.codes.request.account_not_eligible],
        [404, 'request.not_found', errors.codes.request.not_found],
        [500, 'integrity.failed', errors.categories.integrity],
        [503, 'server.unavailable', errors.codes.server.unavailable],
      ] as const) {
        await scripted({ [`DELETE ${ALLOWLIST}/${OTHER}`]: refusal(status, code) });
        const state = await change({ id: OTHER, change: 'remove', path: PATH });
        expect(state.error).not.toContain(code);
        expect(state).toEqual({ error: text });
      }
    }
    expect(steps).toEqual([]);
  });

  it('a session to renew is renewed and comes back to the list, filters and page kept', async () => {
    await scripted({ [`PUT ${ALLOWLIST}/${OTHER}`]: refusal(401, 'session.renewal_required'), [RENEWAL]: grant });
    expect(await redirected(() => change({ id: OTHER, change: 'add', path: FILTERED }))).toBe(FILTERED);
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    expect(flashed()).toBe(`warning.${ptBR.feedback.allowlistNotChanged}`);
    cookieJar['__Host-gmshield-session'] = `${SESSION}.9999999999`;
    cookieJar['__Host-gmshield-lang'] = 'en';
    await scripted({ 'GET /api/v1/me': refusal(401, 'session.renewal_required'), [RENEWAL]: grant });
    expect(await redirected(() => change({ id: OTHER, change: 'add', path: 'https://evil.test/' }))).toBe(PATH);
    expect(sent().some((call) => call.includes('allowlist'))).toBe(false);
    expect(flashed()).toBe('warning.The change was not made. Try again.');
  });

  it('without a session, or an ended one, it goes to the sign-in and back to the list', async () => {
    const ended = `/sign-in/ended?next=${encodeURIComponent(FILTERED)}`;
    await scripted({ [`PUT ${ALLOWLIST}/${OTHER}`]: refusal(401, 'session.required') });
    expect(await redirected(() => change({ id: OTHER, change: 'add', path: FILTERED }))).toBe(ended);
    cookieJar = {};
    expect(await redirected(() => change({ id: OTHER, change: 'add', path: FILTERED }))).toBe(ended);
  });

  it('a malformed form never reaches the backend', async () => {
    const server = await scripted({});
    for (const fields of [{}, { id: 'x', change: 'add' }, { id: `${OTHER}/..`, change: 'add' }, { id: OTHER, change: 'block' }, { id: OTHER }]) {
      expect(await change(fields as Record<string, string>)).toEqual({ error: ptBR.errors.codes.request.invalid });
    }
    expect(server.calls).toEqual([]);
  });

  it('a row has the one action its account allows, or none', async () => {
    const rows = [
      ['ordinary', 'active', 'add'],
      ['ordinary', 'unconfirmed', null],
      ['ordinary', 'blocked', null],
      ['ordinary', 'deleting', null],
      ['allowlisted', 'active', 'remove'],
      ['allowlisted', 'blocked', 'remove'],
      ['allowlisted', 'deleting', null],
      [null, null, null],
      ['future_tier', 'active', null],
    ] as const;
    const items = rows.map(([tier, state], index) => ({
      id: index === 4 ? ME_ID : `0190a0b0-0000-7000-8000-00000000000${index + 1}`,
      username: `mestre_${index}`,
      tier,
      state,
      createdAt: '2026-11-18T12:00:00Z',
      lastActivityAt: null,
      storageBytes: 0,
      questions: 0,
      costNanos: '0',
    }));
    await scripted({ 'GET /api/v1/administration/accounts?limit=10': { status: 200, body: { items, total: items.length } } });
    const html = renderToStaticMarkup(await AccountsPage());
    const bodies = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((row) => row[1]!).slice(1);
    const { add, remove, removeSelfConsequence, removeConsequence } = ptBR.administration.accounts.allowlist;
    expect(bodies.map((row) => (row.includes(`>${add}</button>`) ? 'add' : row.includes(`>${remove}</button>`) ? 'remove' : null))).toEqual(
      rows.map(([, , action]) => action),
    );
    expect(bodies[4]).toContain(removeSelfConsequence);
    expect(bodies[5]).toContain(removeConsequence);
  });

  it('the page gives its rows the list address, with its filters and page', async () => {
    const item = { id: OTHER, username: 'davi', tier: 'ordinary', state: 'active', createdAt: '2026-11-18T12:00:00Z', lastActivityAt: null, storageBytes: 0, questions: 0, costNanos: '0' };
    await scripted({ 'GET /api/v1/administration/accounts?limit=10&offset=10&tier=ordinary&state=active': { status: 200, body: { items: [item], total: 11 } } });
    const page = await AccountsPage({ searchParams: Promise.resolve({ tier: 'ordinary', state: 'active', page: '2' }) });
    type Node = { props: { rows?: { cells: { props: { path: string } }[] }[]; children?: Node[] } };
    const table = (page as unknown as Node).props.children!.find((child) => child.props.rows !== undefined)!;
    expect(table.props.rows![0]!.cells.at(-1)!.props.path).toBe(`${PATH}?tier=ordinary&state=active&page=2`);
  });

  it('the audit log has words for both, and both languages have the same keys', () => {
    expect(actionText('account.allowlisted', translator('pt-BR'))).toBe('Conta adicionada à lista de permissão');
    expect(actionText('account.allowlist_removed', translator('pt-BR'))).toBe('Conta removida da lista de permissão');
    expect(actionText('account.allowlist_removed', translator('en'))).toBe('Account removed from the allowlist');
    expect(Object.keys(en.administration.accounts.allowlist)).toEqual(Object.keys(ptBR.administration.accounts.allowlist));
  });
});
