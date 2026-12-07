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
const { changeAccountAction, signInAgainAction } = await import('@/app/(signed-in)/administration/accounts/actions');
const { actionText, auditRow } = await import('@/app/(signed-in)/administration/audit/rows');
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
const BLOCKS = '/api/v1/administration/blocks';
const ACCOUNTS = '/api/v1/administration/accounts';
const NOTHING = { error: null, reauthenticate: false };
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
  return changeAccountAction(NOTHING, data);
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

describe('the actions on an account (Stories 9.6 and 9.7)', () => {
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
        expect(await change({ id: OTHER, change: kind, path: FILTERED })).toEqual(NOTHING);
        expect(sent()).toEqual(['GET /api/v1/me', `${method} ${ALLOWLIST}/${OTHER}`]);
        expect(server.calls.every((call) => call.headers['x-session-token'] === SESSION)).toBe(true);
        expect(flashed()).toBe(`success.${messages.feedback[toast]}`);
        expect(steps).toEqual(['set __Host-gmshield-flash', 'revalidate / layout']);
      }
    }
  });

  it('removing oneself renews the session here, then goes home with the toast', async () => {
    await scripted({ [`DELETE ${ALLOWLIST}/${ME_ID}`]: { status: 204 }, [RENEWAL]: grant });
    expect(await redirected(() => change({ id: ME_ID, change: 'remove', path: FILTERED }))).toBe('/questions');
    expect(sent().at(-1)).toBe(RENEWAL);
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    expect(flashed()).toBe(`success.${ptBR.feedback.allowlistLeft}`);
    expect(steps.at(-1)).toBe('revalidate / layout');
  });

  it('a renewal another request won still goes home; an ended session goes to the sign-in', async () => {
    await scripted({ [`DELETE ${ALLOWLIST}/${ME_ID}`]: { status: 204 }, [RENEWAL]: refusal(409, 'session.already_renewed') });
    expect(await redirected(() => change({ id: ME_ID, change: 'remove', path: PATH }))).toBe('/questions');
    expect(cookieJar['__Host-gmshield-session']).toContain(SESSION);
    await scripted({ [`DELETE ${ALLOWLIST}/${ME_ID}`]: { status: 204 }, [RENEWAL]: refusal(401, 'session.required') });
    expect(await redirected(() => change({ id: ME_ID, change: 'remove', path: PATH }))).toBe('/sign-in/ended?next=%2Fquestions');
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
        expect(state).toEqual({ error: text, reauthenticate: false });
      }
    }
    expect(steps).toEqual([]);
  });

  it('a session to renew is renewed and comes back to the list, filters and page kept', async () => {
    await scripted({ [`PUT ${ALLOWLIST}/${OTHER}`]: refusal(401, 'session.renewal_required'), [RENEWAL]: grant });
    expect(await redirected(() => change({ id: OTHER, change: 'add', path: FILTERED }))).toBe(FILTERED);
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    expect(flashed()).toBe(`warning.${ptBR.feedback.accountNotChanged}`);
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
    for (const fields of [{}, { id: 'x', change: 'add' }, { id: `${OTHER}/..`, change: 'add' }, { id: OTHER, change: 'toString' }, { id: OTHER }]) {
      expect(await change(fields as Record<string, string>)).toEqual({ error: ptBR.errors.codes.request.invalid, reauthenticate: false });
    }
    expect(server.calls).toEqual([]);
  });

  it('a row has the actions its account allows, or no pill', async () => {
    const rows = [
      ['ordinary', 'active', ['add', 'block', 'delete']],
      ['ordinary', 'unconfirmed', ['delete']],
      ['ordinary', 'blocked', ['unblock', 'delete']],
      ['ordinary', 'deleting', []],
      ['allowlisted', 'active', ['remove']],
      ['allowlisted', 'unconfirmed', ['remove']],
      ['allowlisted', 'blocked', ['unblock', 'remove']],
      ['allowlisted', 'deleting', []],
      [null, null, []],
      ['future_tier', 'active', []],
      ['ordinary', 'future_state', []],
    ] as const;
    const items = rows.map(([tier, state], index) => ({
      id: `0190a0b0-0000-7000-8000-0000000000${index + 10}`,
      username: `mestre_${index}`,
      tier,
      state,
      createdAt: '2026-11-18T12:00:00Z',
      lastActivityAt: null,
      automaticBlock: null,
      storageBytes: 0,
      questions: 0,
      costNanos: '0',
    }));
    await scripted({ 'GET /api/v1/administration/accounts?limit=10': { status: 200, body: { items, total: items.length } } });
    const html = renderToStaticMarkup(await AccountsPage());
    const bodies = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((row) => row[1]!).slice(1);
    expect(bodies.map((row) => [...row.matchAll(/data-change="(\w+)"/g)].map((found) => found[1]))).toEqual(rows.map(([, , changes]) => changes));
    expect(bodies.map((row) => row.includes('aria-expanded'))).toEqual(rows.map(([, , changes]) => changes.length > 0));
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });

  it('the page gives its rows the list address, with its filters and page', async () => {
    const item = { id: OTHER, username: 'davi', tier: 'ordinary', state: 'active', createdAt: '2026-11-18T12:00:00Z', lastActivityAt: null, automaticBlock: null, storageBytes: 0, questions: 0, costNanos: '0' };
    await scripted({ 'GET /api/v1/administration/accounts?limit=10&offset=10&tier=ordinary&state=active': { status: 200, body: { items: [item], total: 11 } } });
    const page = await AccountsPage({ searchParams: Promise.resolve({ tier: 'ordinary', state: 'active', page: '2' }) });
    type Node = { props: { rows?: { cells: { props: { path: string } }[] }[]; children?: Node[] } };
    const table = (page as unknown as Node).props.children!.find((child) => child.props.rows !== undefined)!;
    expect(table.props.rows![0]!.cells.at(-1)!.props.path).toBe(`${PATH}?tier=ordinary&state=active&page=2`);
  });

  it('blocks, unblocks, keeps or deletes: the backend, the toast, the layout read again, and no redirect', async () => {
    await scripted({ [`PUT ${BLOCKS}/${OTHER}`]: { status: 204 }, [`PUT ${BLOCKS}/${OTHER}/permanent`]: { status: 204 }, [`DELETE ${BLOCKS}/${OTHER}`]: { status: 204 }, [`DELETE ${ACCOUNTS}/${OTHER}`]: { status: 204 } });
    for (const [kind, call, toast] of [
      ['block', `PUT ${BLOCKS}/${OTHER}`, 'accountBlocked'],
      ['unblock', `DELETE ${BLOCKS}/${OTHER}`, 'accountUnblocked'],
      ['keep', `PUT ${BLOCKS}/${OTHER}/permanent`, 'accountKept'],
      ['delete', `DELETE ${ACCOUNTS}/${OTHER}`, 'accountDeleting'],
    ] as const) {
      for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
        cookieJar['__Host-gmshield-lang'] = language;
        steps.length = 0;
        expect(await change({ id: OTHER, change: kind, path: FILTERED })).toEqual(NOTHING);
        expect(sent().at(-1)).toBe(call);
        expect(flashed()).toBe(`success.${messages.feedback[toast]}`);
        expect(steps).toEqual(['set __Host-gmshield-flash', 'revalidate / layout']);
      }
    }
  });

  it('each refusal of those is its text, never a code; only the old sign-in asks for a new one', async () => {
    for (const language of ['pt-BR', 'en'] as const) {
      cookieJar['__Host-gmshield-lang'] = language;
      const { codes, categories } = (language === 'en' ? en : ptBR).errors;
      for (const [status, code, text] of [
        [409, 'request.account_allowlisted', codes.request.account_allowlisted],
        [409, 'request.account_not_eligible', codes.request.account_not_eligible],
        [403, 'session.reauthentication_required', codes.session.reauthentication_required],
        [404, 'request.not_found', codes.request.not_found],
        [500, 'integrity.failed', categories.integrity],
      ] as const) {
        const refused = refusal(status, code);
        await scripted({ [`PUT ${BLOCKS}/${OTHER}`]: refused, [`PUT ${BLOCKS}/${OTHER}/permanent`]: refused, [`DELETE ${BLOCKS}/${OTHER}`]: refused, [`DELETE ${ACCOUNTS}/${OTHER}`]: refused });
        for (const kind of ['block', 'unblock', 'keep', 'delete']) {
          const state = await change({ id: OTHER, change: kind, path: FILTERED });
          expect(text).not.toContain(code);
          expect(state).toEqual({ error: text, reauthenticate: code === 'session.reauthentication_required' });
        }
      }
    }
    expect(steps).toEqual([]);
  });

  it('a session to renew is renewed and comes back to the list, for those too', async () => {
    await scripted({ [`DELETE ${ACCOUNTS}/${OTHER}`]: refusal(401, 'session.renewal_required'), [RENEWAL]: grant });
    expect(await redirected(() => change({ id: OTHER, change: 'delete', path: FILTERED }))).toBe(FILTERED);
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    expect(flashed()).toBe(`warning.${ptBR.feedback.accountNotChanged}`);
  });

  it('"Entrar de novo" ends the session and comes back to the list, filters and page kept', async () => {
    const server = await scripted({ 'DELETE /api/v1/session': { status: 204 } });
    const form = new FormData();
    form.set('path', FILTERED);
    expect(await redirected(() => signInAgainAction(form))).toBe('/sign-in?signIn=session.reauthentication_required');
    expect(server.calls).toHaveLength(1);
    expect(cookieJar['__Host-gmshield-session']).toBe('');
    expect(cookieJar['__Host-gmshield-return']).toBe(FILTERED);
    form.set('path', 'https://evil.test/');
    expect(await redirected(() => signInAgainAction(form))).toBe('/sign-in?signIn=session.reauthentication_required');
    expect(cookieJar['__Host-gmshield-return']).toBe(PATH);
  });

  it("the page marks the signed-in administrator's own row, and no other", async () => {
    const item = { username: 'davi', tier: 'allowlisted', state: 'active', createdAt: '2026-11-18T12:00:00Z', lastActivityAt: null, automaticBlock: null, storageBytes: 0, questions: 0, costNanos: '0' };
    const items = [{ ...item, id: ME_ID }, { ...item, id: OTHER }];
    await scripted({ 'GET /api/v1/administration/accounts?limit=10': { status: 200, body: { items, total: 2 } } });
    const page = await AccountsPage();
    type Node = { props: { rows?: { id: string; cells: { props: { self: boolean } }[] }[]; children?: Node[] } };
    const table = (page as unknown as Node).props.children!.find((child) => child.props.rows !== undefined)!;
    expect(table.props.rows!.map((row) => [row.id, row.cells.at(-1)!.props.self])).toEqual([
      [ME_ID, true],
      [OTHER, false],
    ]);
  });

  it('the audit log has words for each, and both languages have the same keys', () => {
    expect(actionText('account.allowlisted', translator('pt-BR'))).toBe('Conta adicionada à lista de permissão');
    expect(actionText('account.allowlist_removed', translator('pt-BR'))).toBe('Conta removida da lista de permissão');
    expect(actionText('account.allowlist_removed', translator('en'))).toBe('Account removed from the allowlist');
    expect(actionText('account.blocked', translator('pt-BR'))).toBe('Conta bloqueada');
    expect(actionText('account.unblocked', translator('en'))).toBe('Account unblocked');
    expect(actionText('account.blocked_automatically', translator('pt-BR'))).toBe('Conta bloqueada automaticamente');
    expect(actionText('account.block_ended', translator('en'))).not.toContain('account.');
    expect(actionText('account.block_kept', translator('en'))).not.toContain('account.');
    expect(actionText('account.terms_accepted', translator('pt-BR'))).not.toContain('account.');
    expect(actionText('account.terms_accepted', translator('en'))).not.toContain('account.');
    expect(Object.keys(en.administration.accounts.block)).toEqual(Object.keys(ptBR.administration.accounts.block));
    expect(Object.keys(en.administration.accounts.actions)).toEqual(Object.keys(ptBR.administration.accounts.actions));
  });

  it('an automatic block in the audit log says why, until when and the last events (Story 9.8)', () => {
    const at = Date.parse('2026-12-03T09:00:00Z');
    const item = {
      id: OTHER,
      at: '2026-12-03T10:00:00Z',
      action: 'account.blocked_automatically',
      actorId: null,
      actorUsername: null,
      accountId: OTHER,
      accountUsername: 'davi',
      details: { sealVersion: 3, kind: 'limit', limit: 'storage', count: 20, endsAt: at + 86_400_000, event1: at, event2: at + 1000 },
    } as unknown as Parameters<typeof auditRow>[0];
    const t = translator('pt-BR');
    expect(auditRow(item, 'pt-BR', t).moments).toEqual([
      { label: 'A conta tentou passar dos limites 20 vezes. O último foi: armazenamento.', times: [] },
      { label: 'Bloqueada até:', times: ['2026-12-04T09:00:00.000Z'] },
      { label: 'Últimas ocorrências:', times: ['2026-12-03T09:00:00.000Z', '2026-12-03T09:00:01.000Z'] },
    ]);
    // Details of a kind without words, or without times, still read as text.
    expect(auditRow({ ...item, details: { kind: 'future', count: 3, endsAt: 'x' } }, 'pt-BR', t).moments).toEqual([
      { label: 'A conta foi bloqueada por 3 ocorrências.', times: [] },
    ]);
    expect(auditRow({ ...item, action: 'account.block_kept', details: { sealVersion: 4 } }, 'pt-BR', t).moments).toBeUndefined();
  });
});
