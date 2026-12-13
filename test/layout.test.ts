import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
let requestHeaders: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers(requestHeaders),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: () => undefined,
  }),
}));
// The shell's client parts ask for the router (the tray refreshes through it); outside Next.js there is none.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { default: SignedInLayout } = await import('@/app/(signed-in)/layout');
// The layout tests' plain page: a heading and one sentence in the interface's language (from Story 5.1 "Personagens"
// lists the campaign's character sheets, in test/artifacts.test.tsx, and no entry page is a placeholder any more).
const { PageHeader } = await import('@/components/PageHeader');
const { PendingRollsSync } = await import('@/components/PendingRollsSync');
const { translator } = await import('@/messages');
const { currentPreferences } = await import('@/preferences');
async function PlainPage() {
  const t = translator((await currentPreferences()).language);
  return createElement('div', null, createElement(PageHeader, { title: t('shell.entries.characters') }), createElement('p', null, t('characters.empty')));
}
const { default: FilesPage } = await import('@/app/(signed-in)/files/page');
type Reply = import('./support/servers').Reply;
const { default: MaterialPage } = await import('@/app/(signed-in)/files/[id]/page');
const { default: PageRoute } = await import('@/app/(signed-in)/files/[id]/pages/[page]/page');
const { default: RecordTypePage } = await import('@/app/(signed-in)/systems/[id]/record-types/[typeId]/page');
const { default: RecordPage } = await import('@/app/(signed-in)/systems/[id]/records/[recordId]/page');
const { default: SearchRecordPage } = await import('@/app/(signed-in)/search/records/[recordId]/page');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;
type GameRecord = import('@/server/library').GameRecord;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const CREDENTIAL = 'configured-service-credential-0123456789';
const ACCOUNT_ID = '0190a0b0-0000-7000-8000-0000000000a1';
const ME = { status: 200, body: { id: ACCOUNT_ID, username: 'Mestre_Ana' } };
const CAMPAIGN = {
  status: 200,
  body: { id: '0190a0b0-0000-7000-8000-000000000002', name: 'First campaign', system: { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Untitled system' } },
};

const MATERIALS = 'GET /api/v1/materials?state=uploading&state=waiting&state=processing&state=needs_review&state=failed&limit=50';
const MATERIAL_ID = '0190a0b0-0000-7000-8000-000000000003';
/** Story 3.3: a material's version and place, which every material of the contract carries (here: none). */
const PLACE = { version: 0, belonging: { campaign: null, systems: [] }, serving: null, superseded: [], original: null };

let backend: Scripted | undefined;
async function useBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  return backend;
}

function problem(status: number, code: string) {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params: {}, traceId: 't' } };
}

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

async function layoutHtml(page: unknown = createElement('p', null, 'page')): Promise<string> {
  return renderToStaticMarkup(await SignedInLayout({ children: page as never }));
}

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
  requestHeaders = { 'x-gmshield-path': '/systems' };
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('the signed-in layout (Story 1.11)', () => {
  it('loads the account and its current campaign with the session, and shows them in the shell', async () => {
    const server = await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN });
    cookieJar['__Host-gmshield-lang'] = 'en';
    const html = await layoutHtml(await PlainPage());

    expect(html).toContain('Untitled system');
    expect(html).toContain('First campaign');
    // Usability pass: the account menu, in the bar, names the account under a small label.
    expect(html).toMatch(/Signed in as<\/span><span[^>]*>Mestre_Ana<\/span>/);
    expect(html).toContain('aria-label="Account of Mestre_Ana"');
    expect(html).toContain('<main');
    expect(html).toContain('<h1');
    expect(html).toContain('This campaign has no character sheets yet.');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    // The sidebar, then the context bar, then the main column.
    expect(html.indexOf('data-testid="sidebar"')).toBeLessThan(html.indexOf('aria-label="System and campaign"'));
    expect(html.indexOf('aria-label="System and campaign"')).toBeLessThan(html.indexOf('<main'));
    expect(server.calls.map((call) => `${call.method} ${call.url}`).sort()).toEqual([
      // Chat sidebar (2026-12-10): every chat type's latest conversations in the current campaign, in one read, for "Recentes".
      'GET /api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/conversations/recent?limit=5',
      'GET /api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/scope',
      'GET /api/v1/campaigns/current',
      'GET /api/v1/campaigns?limit=50',
      'GET /api/v1/conversations/current',
      'GET /api/v1/incident-notice',
      MATERIALS,
      'GET /api/v1/me',
      'GET /api/v1/spending',
      'GET /api/v1/systems?limit=50',
    ]);
    for (const call of server.calls) {
      expect(call.headers['x-session-token']).toBe(SESSION);
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    }
  });

  it.each([true, false])('Story 9.1: the account menu links to the administration only for an administrator (%s)', async (administrator) => {
    await useBackend({ 'GET /api/v1/me': { status: 200, body: { ...ME.body, administrator } }, 'GET /api/v1/campaigns/current': CAMPAIGN });
    expect((await layoutHtml()).includes('href="/administration"')).toBe(administrator);
  });

  it('F15: an administrator signed in with a password gets no link, and the line that says to sign in with Google', async () => {
    await useBackend({
      'GET /api/v1/me': { status: 200, body: { ...ME.body, administrator: false, administrationNeedsGoogle: true } },
      'GET /api/v1/campaigns/current': CAMPAIGN,
    });
    const html = await layoutHtml();
    expect(html.includes('href="/administration"')).toBe(false);
    expect(html).toContain('Para administrar, entre com o Google.');
  });

  it('the sidebar starts as the cookie says', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN });
    expect(await layoutHtml()).toContain('data-wide="open"');
    cookieJar['__Host-gmshield-sidebar'] = 'closed';
    expect(await layoutHtml()).toContain('data-wide="closed"');
    cookieJar['__Host-gmshield-sidebar'] = '<script>';
    expect(await layoutHtml()).toContain('data-wide="open"');
  });

  it("Story 6.4 part B: sends the account's waiting dice rolls on every signed-in page, given the account's id, rendering nothing", async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN });
    const tree = await SignedInLayout({ children: createElement('p', null, 'page') });
    const found: unknown[] = [];
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(visit);
      } else if (typeof node === 'object' && node !== null && 'props' in node) {
        const element = node as { type: unknown; props: { children?: unknown } & Record<string, unknown> };
        if (element.type === PendingRollsSync) {
          found.push(element.props);
        }
        visit(element.props.children);
      }
    };
    visit(tree);
    expect(found).toEqual([{ accountId: ACCOUNT_ID }]);
    // It renders nothing of its own.
    expect(renderToStaticMarkup(createElement(PendingRollsSync, { accountId: ACCOUNT_ID }))).toBe('');
  });

  // Story 8.4: through /sign-in/return, which keeps the page for after the sign-in and shows no notice.
  it('signed out: the sign-in screen through /sign-in/return, coming back to the same page, with no backend call', async () => {
    const server = await useBackend({});
    cookieJar = {};
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in/return?next=%2Fsystems');
    requestHeaders = { 'x-gmshield-path': '/account' };
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in/return?next=%2Faccount');
    requestHeaders = { 'x-gmshield-path': '//evil.example/x' };
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in/return?next=%2F');
    expect(server.calls).toEqual([]);
  });

  it('an ended session goes through /sign-in/ended and comes back to the same page', async () => {
    await useBackend({ 'GET /api/v1/me': problem(401, 'session.required'), 'GET /api/v1/campaigns/current': problem(401, 'session.required') });
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in/ended?next=%2Fsystems');
    requestHeaders = { 'x-gmshield-path': '//evil.example/x' };
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in/ended?next=%2F');
  });

  it('a seal version that rose goes through /session/renew and comes back to the same page', async () => {
    requestHeaders = { 'x-gmshield-path': '/files' };
    await useBackend({ 'GET /api/v1/me': problem(401, 'session.renewal_required'), 'GET /api/v1/campaigns/current': CAMPAIGN });
    expect(await redirectOf(() => layoutHtml())).toBe('/session/renew?next=%2Ffiles');
  });

  it('any other failure of the account: the sign-in screen at /sign-in, which says what happened', async () => {
    await useBackend({ 'GET /api/v1/me': problem(500, 'integrity.failed'), 'GET /api/v1/campaigns/current': CAMPAIGN });
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in');
  });

  it('no campaign: the shell says so; a campaign that cannot be loaded: a notice in the main column', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': problem(404, 'request.not_found') });
    let html = await layoutHtml(await PlainPage());
    expect(html).toContain('Nenhuma campanha');
    expect(html).not.toContain('role="status"');
    expect(html).toContain('Esta campanha ainda não tem fichas de personagem.');
    await backend!.close();

    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': problem(503, 'server.unavailable') });
    html = await layoutHtml();
    expect(html).toContain('role="status"');
    expect(html).toContain('O serviço está indisponível agora. Tente de novo em instantes.');
    expect(html).toContain('Nenhuma campanha');
  });

  it('a new conversation (Story 2.4, from Story 3.10 at /questions/new) is the composer, and with no source the empty state', async () => {
    const conversation = { campaignId: '0190a0b0-0000-7000-8000-000000000002', hasSources: false };
    const review = { items: [{ id: MATERIAL_ID, name: 'Bestiário.pdf', state: 'needs_review', kind: 'rulebook' }] };
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [MATERIALS]: { status: 200, body: { items: [] } },
      'GET /api/v1/conversations/current': { status: 200, body: conversation },
      'GET /api/v1/materials?state=needs_review&limit=1': { status: 200, body: review },
    });
    requestHeaders = { 'x-gmshield-path': '/questions/new' };
    const { default: QuestionsPage } = await import('@/app/(signed-in)/questions/new/page');

    let html = await layoutHtml(await QuestionsPage());

    expect(html).toContain('<h1');
    expect(html).toContain('Consultas');
    expect(html).toContain('aria-label="Enviar"');
    expect(html).toContain('<textarea');
    expect(html).toContain('Esta campanha ainda não tem fontes aceitas.');
    expect(html).toContain('Enviar um arquivo');
    expect(html).toContain(`href="/files/${MATERIAL_ID}"`);
    expect(html).toContain('Revisar Bestiário.pdf');
    expect(html).not.toContain('style=');
    const asked = server.calls.find((request) => request.url === '/api/v1/conversations/current');
    expect(asked?.headers['x-session-token']).toBe(SESSION);

    await backend?.close();
    await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [MATERIALS]: { status: 200, body: { items: [] } },
      'GET /api/v1/conversations/current': { status: 200, body: { ...conversation, hasSources: true } },
      'GET /api/v1/materials?state=needs_review&limit=1': { status: 200, body: { items: [] } },
    });
    cookieJar = { ...cookieJar, '__Host-gmshield-lang': 'en' };
    html = await layoutHtml(await QuestionsPage());
    expect(html).toContain('aria-label="Send"');
    expect(html).not.toContain('has no accepted sources');
  });
});

describe('an account on an older version of the terms (Story 10.2)', () => {
  const older = { status: 200, body: { ...ME.body, termsAccepted: false } };

  it.each([
    ['/systems', '/accept-terms?next=%2Fsystems'],
    ['/search?q=dragon', '/accept-terms?next=%2Fsearch%3Fq%3Ddragon'],
    ['/accounting', '/accept-terms?next=%2Faccounting'],
    ['/account/other', '/accept-terms?next=%2Faccount%2Fother'],
    ['//evil.example/x', '/accept-terms?next=%2F'],
  ])('is asked before %s, and comes back to it', async (path, to) => {
    requestHeaders = { 'x-gmshield-path': path };
    await useBackend({ 'GET /api/v1/me': older, 'GET /api/v1/campaigns/current': CAMPAIGN });
    expect(await redirectOf(() => layoutHtml())).toBe(to);
  });

  it.each(['/account', '/account?delete=confirm'])('opens %s without the navigation, with the way to accept and to sign out', async (path) => {
    requestHeaders = { 'x-gmshield-path': path };
    await useBackend({ 'GET /api/v1/me': older, 'GET /api/v1/campaigns/current': CAMPAIGN });
    const html = await layoutHtml();
    expect(html).toContain('<p>page</p>');
    expect(html).not.toContain('data-testid="sidebar"');
    expect(html).not.toContain('aria-label="System and campaign"');
    expect([...html.matchAll(/href="([^"]+)"/g)].map((link) => link[1])).toEqual(['/accept-terms']);
    expect(html).toContain('>Sair<');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });

  it.each([true, undefined])('is not asked when the backend says %s', async (termsAccepted) => {
    await useBackend({ 'GET /api/v1/me': { status: 200, body: { ...ME.body, termsAccepted } }, 'GET /api/v1/campaigns/current': CAMPAIGN });
    expect(await layoutHtml()).toContain('data-testid="sidebar"');
  });
});

describe('the security-incident notice in the layout (Story 10.3)', () => {
  const INCIDENT = { status: 200, body: { notice: { id: '019a0000-0000-7000-8000-00000000a103', textPtBr: 'Troque sua senha <b>agora</b>.', textEn: 'Change your password now.', publishedAt: '2026-12-04T12:00:00Z' } } };
  const lines = (html: string) =>
    [...html.matchAll(/<div ([^>]*)data-status="(\w+)"[^>]*>(.*?)<\/div>/g)].map((match) => [match[2], match[3]!.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()]);

  it('is the first line of the main column, above the spending notice, as text, with no dismiss control, in both languages', async () => {
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      'GET /api/v1/incident-notice': INCIDENT,
      'GET /api/v1/spending': { status: 200, body: { ceilingReachedUntil: '2027-01-01T00:00:00Z' } },
    });
    let html = await layoutHtml();
    expect(lines(html).map(([status, text]) => [status, text!.slice(0, 40)])).toEqual([
      ['warning', 'Atenção Incidente de segurança: Troque s'],
      ['warning', 'Atenção O teto de gasto com IA deste mês'],
    ]);
    expect(html).toContain('Troque sua senha &lt;b&gt;agora&lt;/b&gt;.');
    expect(html).not.toContain('<b>');
    expect(html.indexOf('Incidente de segurança')).toBeGreaterThan(html.indexOf('<main'));
    // Only the spending notice can be dismissed.
    expect(html.match(/aria-label="Dispensar aviso"/g)).toHaveLength(1);
    expect(html.indexOf('Incidente de segurança')).toBeLessThan(html.indexOf('Dispensar aviso'));
    expect(server.calls.find((call) => call.url === '/api/v1/incident-notice')!.headers['x-session-token']).toBe(SESSION);
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = await layoutHtml();
    expect(lines(html)[0]).toEqual(['warning', 'Warning Security incident: Change your password now.']);
  });

  it.each([
    ['none shown', { status: 200, body: { notice: null } }],
    ['no notice field', { status: 200, body: {} }],
    ['a notice without texts', { status: 200, body: { notice: { id: 'x' } } }],
    ['a failed read', { status: 500, body: { status: 500, category: 'server', code: 'server.unexpected', params: {} } }],
  ])('shows no line for %s, and the page renders', async (_case, reply) => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, 'GET /api/v1/incident-notice': reply });
    const html = await layoutHtml();
    expect(html).not.toContain('Incidente de segurança');
    expect(html).toContain('<p>page</p>');
  });

  it('is also shown in the Account-only mode of an account on older terms', async () => {
    requestHeaders = { 'x-gmshield-path': '/account' };
    await useBackend({ 'GET /api/v1/me': { status: 200, body: { ...ME.body, termsAccepted: false } }, 'GET /api/v1/campaigns/current': CAMPAIGN, 'GET /api/v1/incident-notice': INCIDENT });
    const html = await layoutHtml();
    expect(html).not.toContain('data-testid="sidebar"');
    expect(lines(html).map(([status, text]) => [status, text!.slice(0, 40)])).toEqual([['warning', 'Atenção Incidente de segurança: Troque s']]);
    expect(html.indexOf('Incidente de segurança')).toBeLessThan(html.indexOf('<p>page</p>'));
    expect(html).not.toContain('Dispensar aviso');
  });
});

describe("the sidebar's recent conversations in the layout (chat sidebar, 2026-12-10)", () => {
  const RECENT = 'GET /api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/conversations/recent?limit=5';
  const chat = (id: string, area: string, name: string) => ({ id, area, name, questions: 1, createdAt: '2026-12-01T10:00:00Z', lastAskedAt: '2026-12-09T10:00:00Z', version: 0 });

  it("reads every chat type's latest conversations of the current campaign in one call and lists the page's type under \"Recentes\"", async () => {
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [RECENT]: {
        status: 200,
        body: {
          // An area the answer leaves out (an older backend's) is an empty one.
          areas: [
            { area: 'questions', items: [chat('0190a0b0-0000-7000-8000-000000000020', 'questions', 'Descanso dos personagens')], total: 9 },
            { area: 'rules', items: [chat('0190a0b0-0000-7000-8000-000000000023', 'rules', 'Fabricar itens')], total: 1 },
            { area: 'monsters', items: [chat('0190a0b0-0000-7000-8000-000000000024', 'monsters', 'Guardião do pântano')], total: 1 },
          ],
        },
      },
    });
    const html = await layoutHtml();

    expect(server.calls.find((call) => `${call.method} ${call.url}` === RECENT)?.headers['x-session-token']).toBe(SESSION);
    // One read, never one per chat type.
    expect(server.calls.filter((call) => call.url.includes('/conversations?'))).toEqual([]);
    // The layout's own test page is not a conversation: Consultas is the chosen type.
    expect(html).toContain('href="/questions/0190a0b0-0000-7000-8000-000000000020"');
    expect(html).toContain('Descanso dos personagens');
    // One of nine is listed: the rest are on the history page.
    expect(html).toMatch(/<a[^>]*href="\/questions\/history"[^>]*>Ver todas \(9\)/);
    expect(html).not.toContain('Fabricar itens');
    expect(html).not.toContain('Guardião do pântano');
    expect(html).toContain('<main');
  });

  it('a read that fails leaves every list empty, and the page still renders', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [RECENT]: problem(503, 'server.unavailable') });
    const html = await layoutHtml();
    expect(html).toContain('Nenhuma conversa ainda.');
    expect(html).toContain('<main');
  });

  it('without a current campaign no list is read, and the sidebar says a campaign comes first', async () => {
    const server = await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': problem(404, 'request.not_found') });
    const html = await layoutHtml();
    expect(server.calls.filter((call) => call.url.includes('/conversations'))).toEqual([expect.objectContaining({ url: '/api/v1/conversations/current' })]);
    expect(html).toContain('Crie ou escolha uma campanha para conversar.');
  });
});

describe('the campaign switcher in the layout (Story 3.2)', () => {
  it('lists the campaigns in use with their system, the current one marked "atual" and not a choice', async () => {
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      'GET /api/v1/campaigns?limit=50': {
        status: 200,
        body: {
          items: [
            { id: '0190a0b0-0000-7000-8000-000000000040', name: 'Mesa de quinta', system: { id: '0190a0b0-0000-7000-8000-000000000030', name: 'D&D', edition: '5.2.1' }, archived: false },
            { id: '0190a0b0-0000-7000-8000-000000000002', name: 'First campaign', system: { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Untitled system', edition: null }, archived: false },
          ],
        },
      },
    });
    const html = await layoutHtml();

    expect(server.calls.find((call) => call.url === '/api/v1/campaigns?limit=50')?.headers['x-session-token']).toBe(SESSION);
    // In the context bar alone since the chat sidebar (2026-12-10): one list.
    expect(html.match(/aria-label="Suas campanhas"/g)).toHaveLength(1);
    expect(html).toContain('Mesa de quinta');
    expect(html).toContain('D&amp;D 5.2.1');
    expect(html).toContain('Untitled system');
    // The other campaign is a choice: a submit button posting its id.
    expect(html).toMatch(/<input type="hidden" name="id" value="0190a0b0-0000-7000-8000-000000000040"\/><button type="submit"[^>]*>.*?Mesa de quinta/);
    // The current one is marked in words and is not a choice.
    const marked = [...html.matchAll(/<span[^>]*aria-current="true"[^>]*>(.*?)<\/span><\/li>/g)].map((match) => match[1]!);
    expect(marked).toHaveLength(1);
    for (const item of marked) {
      expect(item).toContain('First campaign');
      expect(item).toContain('atual');
    }
    expect(html).not.toContain('name="id" value="0190a0b0-0000-7000-8000-000000000002"');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });
});

describe("the guided upload's places in the layout (Story 10.4)", () => {
  it('leaves the current sample campaign and the sample system out of the places and of where an upload starts', async () => {
    const SAMPLE_SYSTEM = '0190a0b0-0000-7000-8000-000000000050';
    const SAMPLE_CAMPAIGN = '0190a0b0-0000-7000-8000-000000000051';
    const OWN_SYSTEM = '0190a0b0-0000-7000-8000-000000000030';
    const OWN_CAMPAIGN = '0190a0b0-0000-7000-8000-000000000040';
    const sampleSystem = { id: SAMPLE_SYSTEM, name: 'D&D SRD 5.2.1 (exemplo)', edition: '5.2.1', sample: true };
    await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': {
        status: 200,
        body: { id: SAMPLE_CAMPAIGN, name: 'Exemplo', system: sampleSystem, sample: true, archived: false },
      },
      'GET /api/v1/campaigns?limit=50': {
        status: 200,
        body: {
          items: [
            { id: SAMPLE_CAMPAIGN, name: 'Exemplo', system: sampleSystem, archived: false, sample: true },
            { id: OWN_CAMPAIGN, name: 'Mesa de quinta', system: { id: OWN_SYSTEM, name: 'D&D', edition: null, sample: false }, archived: false, sample: false },
          ],
        },
      },
      'GET /api/v1/systems?limit=50': {
        status: 200,
        body: {
          items: [
            { ...sampleSystem, description: null, version: 0 },
            { id: OWN_SYSTEM, name: 'D&D', edition: null, description: null, version: 0, sample: false },
          ],
        },
      },
    });
    const tree = await SignedInLayout({ children: createElement('p', null, 'page') });
    const found: unknown[] = [];
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(visit);
      } else if (typeof node === 'object' && node !== null && 'props' in node) {
        const element = node as { props: { children?: unknown } & Record<string, unknown> };
        if ('belonging' in element.props) {
          found.push(element.props.belonging);
        }
        visit(element.props.children);
      }
    };
    visit(tree);

    expect(found).toEqual([
      {
        campaigns: [{ id: OWN_CAMPAIGN, name: 'Mesa de quinta', system: { id: OWN_SYSTEM, name: 'D&D' } }],
        systems: [{ id: OWN_SYSTEM, name: 'D&D' }],
        current: null,
      },
    ]);
  });
});

describe("the context bar's scope summary (Story 3.6)", () => {
  const SCOPE = 'GET /api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/scope';
  const scope = (fields: Record<string, boolean>) => ({
    status: 200,
    body: { version: 0, campaignTier: true, systemTier: true, otherTier: false, modelKnowledge: false, materials: [], ...fields },
  });
  /** The scope summary's button: its spoken name and the summary shown. */
  const summaryOf = (html: string) => /<button[^>]*aria-label="(?:Escopo|Scope): ([^"]*)"[^>]*aria-expanded="false"[^>]*>(?:<span[^>]*><svg[\s\S]*?<\/svg><\/span>)?<span[^>]*>([^<]*)<\/span>/.exec(html);

  it('reads the current campaign\'s scope with the session and shows its summary after the campaign, in both languages', async () => {
    const routes: Record<string, { status: number; body: unknown }> = { 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [SCOPE]: scope({}) };
    const server = await useBackend(routes);
    let html = await layoutHtml();
    expect(summaryOf(html)?.[2]).toBe('Campanha + Sistema · conhecimento do modelo desligado');
    expect(summaryOf(html)?.[1]).toBe('Campanha + Sistema · conhecimento do modelo desligado');
    expect(server.calls.find((call) => `${call.method} ${call.url}` === SCOPE)?.headers['x-session-token']).toBe(SESSION);
    // After the campaign's name, inside the context bar.
    const bar = html.slice(html.indexOf('aria-label="Sistema e campanha"'), html.indexOf('<main'));
    expect(bar.indexOf('First campaign')).toBeLessThan(bar.indexOf('Campanha + Sistema'));
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = await layoutHtml();
    expect(summaryOf(html)?.[2]).toBe('Campaign + System · model knowledge off');
    // Every tier off: no sources; the other tier and model knowledge on.
    routes[SCOPE] = scope({ campaignTier: false, systemTier: false });
    expect(summaryOf(await layoutHtml())?.[2]).toBe('No sources · model knowledge off');
    routes[SCOPE] = scope({ campaignTier: false, otherTier: true, modelKnowledge: true });
    expect(summaryOf(await layoutHtml())?.[2]).toBe('System + Other · model knowledge on');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });

  it('a scope that cannot be read: system › campaign without a summary, and the page still renders', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [SCOPE]: problem(503, 'server.unavailable') });
    const html = await layoutHtml(await PlainPage());
    expect(summaryOf(html)).toBeNull();
    expect(html).not.toContain('conhecimento do modelo');
    expect(html).toContain('Untitled system');
    expect(html).toContain('First campaign');
    expect(html).toContain('Esta campanha ainda não tem fichas de personagem.');
  });

  it('no current campaign: no summary, and no scope is asked for', async () => {
    const server = await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': problem(404, 'request.not_found') });
    const html = await layoutHtml();
    expect(summaryOf(html)).toBeNull();
    expect(html).not.toContain('conhecimento do modelo');
    expect(server.calls.map((call) => call.url).filter((url) => url.endsWith('/scope'))).toEqual([]);
  });
});

describe('the questions page with no campaign (Story 3.2)', () => {
  it('shows the composer disabled with the reason and a link to a new campaign, not "Não encontrado."', async () => {
    await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': problem(404, 'request.not_found'),
      'GET /api/v1/campaigns?limit=50': { status: 200, body: { items: [] } },
      [MATERIALS]: { status: 200, body: { items: [] } },
      'GET /api/v1/conversations/current': problem(404, 'request.not_found'),
      'GET /api/v1/materials?state=needs_review&limit=1': { status: 200, body: { items: [] } },
    });
    requestHeaders = { 'x-gmshield-path': '/questions/new' };
    const { default: QuestionsPage } = await import('@/app/(signed-in)/questions/new/page');

    const html = await layoutHtml(await QuestionsPage());

    expect(html).toContain('Não há campanha em uso: crie uma para fazer perguntas.');
    expect(html).toMatch(/<textarea[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*aria-label="Enviar"[^>]*disabled=""|<button[^>]*disabled=""[^>]*aria-label="Enviar"/);
    expect(html).toContain('href="/campaigns/new"');
    expect(html).not.toContain('Não encontrado.');
    // The switcher says there is none, and still offers a new campaign.
    expect(html).toContain('Nenhuma campanha');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });
});

describe('the upload tray and the material page (Story 1.14)', () => {
  const uploading = {
    id: MATERIAL_ID,
    name: 'Livro do Jogador.pdf',
    state: 'uploading',
    kind: 'rulebook',
    upload: { id: '0190a0b0-0000-7000-8000-000000000005', offset: 1024, length: 4096, expiresAt: '2099-01-01T06:00:00Z' },
  };

  it('asks for the tray states with the session and shows each row with its pill and a link to its page', async () => {
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [MATERIALS]: { status: 200, body: { items: [uploading, { id: '0190a0b0-0000-7000-8000-000000000006', name: 'Bestiário.pdf', state: 'needs_review' }] } },
    });
    const html = await layoutHtml();

    expect(server.calls.find((call) => `${call.method} ${call.url}` === MATERIALS)?.headers['x-session-token']).toBe(SESSION);
    expect(html).toContain('aria-label="Arquivos em andamento"');
    expect(html).toContain(`href="/files/${MATERIAL_ID}"`);
    expect(html).toContain('Livro do Jogador.pdf');
    // No live upload in this tab: the row is interrupted, and offers Retomar.
    expect(html).toContain('Envio interrompido.');
    expect(html).toContain('Retomar');
    // Usability pass: a material that needs review is no longer "in progress". It waits for the GM in the notice
    // and under the bell, and the tray keeps the files in motion.
    expect(html).toContain('Bestiário.pdf foi lido e precisa de revisão: confira o relatório e aceite para usá-lo nas respostas.');
    expect(html).not.toContain('data-state="needs_review"');
    // Chat sidebar (2026-12-10): the tray is the activity panel, after the main column and outside the sidebar;
    // "Adicionar Arquivo" is a button of the profile menu; the dialog is in the page, closed.
    expect(html.indexOf('</main>')).toBeLessThan(html.indexOf('aria-label="Arquivos em andamento"'));
    expect(html).toMatch(/data-guide="tray"/);
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*>.*?Adicionar Arquivo<\/span><\/button>/);
    expect(html).not.toContain('href="/files/add"');
    expect(html).toContain('<dialog');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });

  it('a tray that cannot be loaded shows no row and leaves the page as it is', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [MATERIALS]: problem(503, 'server.unavailable') });
    const html = await layoutHtml();
    expect(html).not.toContain('Arquivos em andamento');
    expect(html).toContain('Adicionar Arquivo');
    expect(html).not.toContain('role="status"');
  });

  it('an ended session met by the tray goes through /sign-in/ended', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [MATERIALS]: problem(401, 'session.required') });
    expect(await redirectOf(() => layoutHtml())).toBe('/sign-in/ended?next=%2Fsystems');
  });

  it('the material page shows the name and the state pill, in both languages', async () => {
    const server = await useBackend({
      [`GET /api/v1/materials/${MATERIAL_ID}`]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state: 'waiting' } },
    });
    let html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('<h1');
    expect(html).toContain('Livro do Jogador.pdf');
    expect(html).toContain('aguardando');
    expect(html).toContain('data-state="waiting"');
    expect(server.calls[0]?.headers['x-session-token']).toBe(SESSION);
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('waiting');
    expect(html).toContain('State');
  });

  it('"Baixar original" sits in the header before "Excluir" only when the material has an original, in both languages (Story 8.6)', async () => {
    const key = `GET /api/v1/materials/${MATERIAL_ID}`;
    const routes: Record<string, { status: number; body: unknown }> = {};
    await useBackend(routes);
    const page = async (language?: 'en') => {
      if (language === undefined) {
        delete cookieJar['__Host-gmshield-lang'];
      } else {
        cookieJar['__Host-gmshield-lang'] = language;
      }
      return renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    };
    routes[key] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state: 'ready', original: { format: 'pdf', sizeBytes: 134217728 } } };
    let html = await page();
    const link = /<a[^>]*data-original=""[^>]*>([^<]*)<\/a>/.exec(html);
    expect(link?.[1]).toBe('Baixar original');
    expect(link?.[0]).toContain(`href="/api/v1/materials/${MATERIAL_ID}/original"`);
    expect(link?.[0]).toContain('download=""');
    expect(link?.[0]).toContain('aria-label="Baixar original (PDF, 134,2 MB)"');
    // In the header's actions, before "Excluir".
    expect(html.indexOf('data-original=""')).toBeLessThan(html.indexOf('>Excluir<'));
    html = await page('en');
    expect(html).toMatch(/<a[^>]*aria-label="Download original \(PDF, 134.2 MB\)"[^>]*>Download original<\/a>/);

    routes[key] = { status: 200, body: { id: MATERIAL_ID, name: 'notas.md', ...PLACE, state: 'ready', original: { format: 'markdown', sizeBytes: 2048 } } };
    expect(await page()).toContain('aria-label="Baixar original (Markdown, 2 KB)"');
    routes[key] = { status: 200, body: { id: MATERIAL_ID, name: 'diario.txt', ...PLACE, state: 'ready', original: { format: 'txt', sizeBytes: 900 } } };
    expect(await page('en')).toContain('aria-label="Download original (text, 900 B)"');

    // No original (its first version not cleaned yet): no link.
    routes[key] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state: 'processing' } };
    html = await page();
    expect(html).not.toContain('data-original');
    expect(html).not.toContain('Baixar original');
  });

  it('a processing material shows its pages in the pill, and a failed one says why, never with a code (Story 1.15)', async () => {
    const key = `GET /api/v1/materials/${MATERIAL_ID}`;
    const routes: Record<string, { status: number; body: unknown }> = {};
    const answer = (body: Record<string, unknown>) => {
      routes[key] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, ...body } };
    };
    const page = async (language?: 'en') => {
      if (language === undefined) {
        delete cookieJar['__Host-gmshield-lang'];
      } else {
        cookieJar['__Host-gmshield-lang'] = language;
      }
      return renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    };
    await useBackend(routes);

    const unsorted = { text: { done: 0, total: 0 }, image: { done: 0, total: 0 }, readDirectly: 0, readByOcr: 0, unreadable: 0, reading: null };
    answer({ state: 'processing', pages: { done: 0, total: 320, ...unsorted } });
    expect(await page()).toContain('processando · 0 de 320 páginas');
    expect(await page('en')).toContain('processing · 0 of 320 pages');

    const failures: [string | undefined, string, string][] = [
      ['ingestion.password_required', 'Este PDF é protegido por senha. Remova a senha e envie o arquivo de novo.', 'This PDF is protected by a password.'],
      ['ingestion.file_unreadable', 'Não foi possível ler este arquivo como PDF.', 'This file could not be read as a PDF.'],
      ['ingestion.too_many_steps', 'precisa de mais etapas do que suas páginas permitem', 'needs more steps than its pages allow'],
      ['ingestion.step_failed', 'Este arquivo não pôde ser processado.', 'This file could not be processed.'],
      ['job.attempts_exhausted', 'Algo deu errado no servidor.', 'Something went wrong on the server.'],
      [undefined, 'Algo deu errado no servidor.', 'Something went wrong on the server.'],
    ];
    for (const [failure, portuguese, english] of failures) {
      answer(failure === undefined ? { state: 'failed' } : { state: 'failed', failure });
      const html = await page();
      expect(html).toContain('falhou');
      expect(html).toContain(portuguese);
      if (failure !== undefined) {
        expect(html).not.toContain(failure);
      }
      expect(await page('en')).toContain(english);
    }
    // A material that is not failed shows no reason.
    answer({ state: 'waiting', failure: 'ingestion.password_required' });
    expect(await page()).not.toContain('senha');
  });

  it('a processing or reviewed material names what is read and lists its pages by outcome (Story 1.17)', async () => {
    const key = `GET /api/v1/materials/${MATERIAL_ID}`;
    const routes: Record<string, { status: number; body: unknown }> = {};
    const answer = (body: Record<string, unknown>) => {
      routes[key] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, ...body } };
    };
    const page = async (language?: 'en') => {
      if (language === undefined) {
        delete cookieJar['__Host-gmshield-lang'];
      } else {
        cookieJar['__Host-gmshield-lang'] = language;
      }
      return renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    };
    const count = (html: string, name: string) => new RegExp(`data-count="${name}"><dt>[^<]*</dt><dd>(\\d+)</dd>`).exec(html)?.[1];
    await useBackend(routes);

    // A mixed book: its text pages being read, its scanned pages waiting for OCR.
    answer({
      state: 'processing',
      pages: { done: 40, total: 444, text: { done: 40, total: 364 }, image: { done: 0, total: 80 }, readDirectly: 40, readByOcr: 0, unreadable: 0, reading: null },
    });
    let html = await page();
    expect(html).toContain('lendo texto · 40 de 364 páginas');
    expect(html).toContain('Lidas diretamente');
    expect([count(html, 'readDirectly'), count(html, 'readByOcr'), count(html, 'waiting')]).toEqual(['40', '0', '404']);
    // No unreadable page yet: not listed.
    expect(html).not.toContain('data-count="unreadable"');
    html = await page('en');
    expect(html).toContain('reading text · 40 of 364 pages');
    expect(html).toContain('Read by OCR');

    answer({
      state: 'processing',
      pages: { done: 376, total: 444, text: { done: 364, total: 364 }, image: { done: 12, total: 80 }, readDirectly: 364, readByOcr: 11, unreadable: 1, reading: null },
    });
    html = await page();
    expect(html).toContain('lendo por OCR · 12 de 80 páginas');
    expect([count(html, 'readDirectly'), count(html, 'readByOcr'), count(html, 'waiting'), count(html, 'unreadable')]).toEqual(['364', '11', '68', '1']);
    expect(html).toContain('Ilegíveis');

    // OCR between text batches: the step in progress reads image pages while later text pages wait.
    answer({
      state: 'processing',
      pages: { done: 8, total: 30, text: { done: 8, total: 18 }, image: { done: 0, total: 12 }, readDirectly: 8, readByOcr: 0, unreadable: 0, reading: 'image' },
    });
    html = await page();
    expect(html).toContain('lendo por OCR · 0 de 12 páginas');
    expect([count(html, 'readDirectly'), count(html, 'readByOcr'), count(html, 'waiting')]).toEqual(['8', '0', '22']);

    // Needs review: no list; the quality report counts the pages from Story 1.20.
    answer({
      state: 'needs_review',
      actions: [],
      pages: { done: 444, total: 444, text: { done: 364, total: 364 }, image: { done: 80, total: 80 }, readDirectly: 364, readByOcr: 79, unreadable: 1, reading: null },
    });
    html = await page();
    expect(html).toContain('precisa de revisão');
    expect(html).not.toContain(' · ');
    expect(html).not.toContain('data-count=');

    // Waiting, ready or failed: no list.
    for (const state of ['waiting', 'ready', 'failed']) {
      answer({ state, pages: { done: 444, total: 444, text: { done: 364, total: 364 }, image: { done: 80, total: 80 }, readDirectly: 364, readByOcr: 80, unreadable: 0, reading: null } });
      expect(await page()).not.toContain('data-count=');
    }
  });

  it('an unknown, malformed or other owner\'s material is the single not-found page', async () => {
    await useBackend({});
    for (const id of [MATERIAL_ID, 'not-a-uuid', '../me']) {
      const thrown = await MaterialPage({ params: Promise.resolve({ id }) }).then(
        () => null,
        (error: unknown) => String((error as { digest?: unknown }).digest ?? ''),
      );
      expect(thrown, id).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    }
  });

  it('another failure on the material page is a notice, never a code', async () => {
    await useBackend({ [`GET /api/v1/materials/${MATERIAL_ID}`]: problem(503, 'server.unavailable') });
    const html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('role="status"');
    expect(html).toContain('O serviço está indisponível agora. Tente de novo em instantes.');
    expect(html).not.toContain('server.unavailable');
  });
});

describe('a page of a material (Story 1.19)', () => {
  const PAGE_13 = `GET /api/v1/materials/${MATERIAL_ID}/pages/13?ground=review`;
  const MATERIAL = `GET /api/v1/materials/${MATERIAL_ID}`;
  const picturePage = {
    page: 13,
    pageTotal: 364,
    picture: { width: 1545, height: 2000 },
    lines: [{ text: 'Plate | 1,500 gp | 18', box: [0.1, 0.2, 0.5, 0.215] }],
    text: null,
    passages: [{ id: '0190a0b0-0000-7000-8000-000000000009', boxes: [[0.1, 0.2, 0.5, 0.215]] }],
  };
  const route = async (page: string, language?: 'en') => {
    if (language === undefined) {
      delete cookieJar['__Host-gmshield-lang'];
    } else {
      cookieJar['__Host-gmshield-lang'] = language;
    }
    return renderToStaticMarkup(await PageRoute({ params: Promise.resolve({ id: MATERIAL_ID, page }) }));
  };

  it('the material page links "Ver páginas" to page 1 once it needs review or is ready, and not before', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {};
    await useBackend(routes);
    for (const state of ['needs_review', 'ready']) {
      routes[MATERIAL] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state } };
      const html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
      expect(html, state).toContain(`href="/files/${MATERIAL_ID}/pages/1"`);
      expect(html).toContain('Ver páginas');
    }
    cookieJar['__Host-gmshield-lang'] = 'en';
    expect(renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }))).toContain('View pages');
    delete cookieJar['__Host-gmshield-lang'];
    for (const state of ['uploading', 'waiting', 'processing', 'failed']) {
      routes[MATERIAL] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state } };
      const html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
      expect(html, state).not.toContain('/pages/');
    }
  });

  it('shows the page with its number, its name back to the material, and both page links in the middle', async () => {
    const server = await useBackend({
      [PAGE_13]: { status: 200, body: picturePage },
      [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state: 'needs_review' } },
    });
    let html = await route('13');
    expect(server.calls.find((call) => `${call.method} ${call.url}` === PAGE_13)?.headers['x-session-token']).toBe(SESSION);
    expect(html).toContain('Página 13 de 364');
    // Usability pass: the material's name is the way back above the title, and the title is the page's place.
    expect(html).toMatch(/<a[^>]*href="\/files\/0190a0b0-0000-7000-8000-000000000003"[^>]*>(<svg.*?<\/svg>)?Livro do Jogador.pdf<\/a>/);
    expect(html).toMatch(/<h1[^>]*>Página 13 de 364<\/h1>/);
    expect(html).toContain(`href="/api/v1/materials/${MATERIAL_ID}/pages/13/picture?ground=review"`);
    expect(html).toContain('Plate | 1,500 gp | 18');
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/12"`);
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/14"`);
    expect(html).toContain('Página anterior');
    expect(html).toContain('Próxima página');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    html = await route('13', 'en');
    expect(html).toContain('Page 13 of 364');
    expect(html).toContain('Previous page');
    expect(html).toContain('Next page');
  });

  it('hides the previous link on the first page and the next link on the last', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'ready' } },
      [`GET /api/v1/materials/${MATERIAL_ID}/pages/1?ground=review`]: { status: 200, body: { ...picturePage, page: 1 } },
      [`GET /api/v1/materials/${MATERIAL_ID}/pages/364?ground=review`]: { status: 200, body: { ...picturePage, page: 364 } },
      [`GET /api/v1/materials/${MATERIAL_ID}/pages/2?ground=review`]: {
        status: 200,
        body: { page: 2, pageTotal: 2, picture: null, lines: [], text: '# Regras\n\nTexto.', passages: [] },
      },
    };
    await useBackend(routes);
    let html = await route('1');
    expect(html).not.toContain('Página anterior');
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/2"`);
    html = await route('364');
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/363"`);
    expect(html).not.toContain('Próxima página');
    // A text page of two: its text, no picture, only the previous link.
    html = await route('2');
    expect(html).toContain('Página 2 de 2');
    expect(html).toContain('# Regras\n\nTexto.');
    expect(html).not.toContain('/picture');
    expect(html).not.toContain('Próxima página');
  });

  it("a page the backend does not serve, another owner's, or a malformed number is the single not-found page", async () => {
    await useBackend({ [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'processing' } } });
    for (const page of ['13', '0', '013', 'x', '-1', '99999999']) {
      const thrown = await PageRoute({ params: Promise.resolve({ id: MATERIAL_ID, page }) }).then(
        () => null,
        (error: unknown) => String((error as { digest?: unknown }).digest ?? ''),
      );
      expect(thrown, page).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    }
  });

  it('another failure on the page route is a notice, never a code', async () => {
    await useBackend({ [PAGE_13]: problem(503, 'server.unavailable') });
    const html = await route('13');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('server.unavailable');
  });
});

describe('the quality report, the actions and the needs-review notice (Story 1.20)', () => {
  const MATERIAL = `GET /api/v1/materials/${MATERIAL_ID}`;
  const REPORT = `GET /api/v1/materials/${MATERIAL_ID}/report`;
  const reviewPages = {
    done: 444,
    total: 444,
    text: { done: 364, total: 364 },
    image: { done: 80, total: 80 },
    readDirectly: 364,
    readByOcr: 77,
    unreadable: 3,
    reading: null,
  };
  const report = {
    outline: [
      { level: 1, title: 'Equipamento', page: 92 },
      { level: 2, title: 'Armaduras <b>pesadas</b>', page: 93 },
      { level: 9, title: 'Muito fundo', page: 94 },
    ],
    unreadable: [
      { firstPage: 9, lastPage: 9 },
      { firstPage: 40, lastPage: 41 },
    ],
    warnings: [
      { code: 'report.pages_unreadable', count: 3 },
      { code: 'report.pages_unopened', count: 1 },
      { code: 'report.something_new', count: 7 },
      { code: 'report.records_unread', count: 10 },
    ],
    records: [
      { type: 'rule', count: 1 },
      { type: 'spell', count: 30 },
      { type: 'monster', count: 2 },
    ],
  };
  const page = async (language?: 'en') => {
    if (language === undefined) {
      delete cookieJar['__Host-gmshield-lang'];
    } else {
      cookieJar['__Host-gmshield-lang'] = language;
    }
    return renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
  };
  const numeral = (html: string, name: string) => new RegExp(`data-numeral="${name}"><dt[^>]*>[^<]*</dt><dd[^>]*>(\\d+)</dd>`).exec(html)?.[1];
  // Story 3.4 part B: the page without its header, whose "Excluir" has a confirmation of its own.
  const withoutHeader = (html: string) => html.replace(/<header[^>]*>.*?<\/header>/s, '');
  // The page's pills, before the (closed) confirmation dialog and its own pills; not "Onde pertence"'s (Story 3.3).
  const buttons = (html: string) =>
    [...(withoutHeader(html).replace(/<section[^>]*aria-labelledby="material-place".*?<\/section>/s, '').split('<dialog')[0] ?? '').matchAll(/<button[^>]*data-variant="(\w+)"[^>]*>([^<]*)<\/button>/g)].map((match) => `${match[2]}:${match[1]}`);

  it('a material that needs review shows its report: numerals, warnings as facts, unreadable pages as links, the outline by level', async () => {
    const server = await useBackend({
      [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', ...PLACE, state: 'needs_review', actions: ['accept', 'reprocess', 'discard'], pages: reviewPages } },
      [REPORT]: { status: 200, body: report },
    });
    let html = await page();

    expect(server.calls.find((call) => `${call.method} ${call.url}` === REPORT)?.headers['x-session-token']).toBe(SESSION);
    expect(html).toContain('Relatório de qualidade');
    expect([numeral(html, 'done'), numeral(html, 'readByOcr'), numeral(html, 'unreadable')]).toEqual(['444', '77', '3']);
    expect(html).toContain('Páginas processadas');
    expect(html).toContain('3 páginas não puderam ser lidas.');
    expect(html).toContain('1 página não pôde ser aberta para leitura.');
    // A warning this release does not know is left out, never shown as its code.
    expect(html).not.toContain('something_new');
    // Story 4.2: the records by type, a plain list of the type's name and count. Story 4.4 part B: a key no record type
    // of the material's systems has (it belongs to none here) shows as its key, after the core types.
    expect(html).toContain('Registros encontrados');
    expect(html).toMatch(
      /<li><span[^>]*>Regra<\/span><span[^>]*>1<\/span><\/li><li><span[^>]*>Magia<\/span><span[^>]*>30<\/span><\/li><li><span[^>]*>monster<\/span><span[^>]*>2<\/span><\/li><\/ul>/,
    );
    expect(html).toContain('Os registros de 10 páginas não puderam ser lidos; os trechos delas foram mantidos.');
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/9">Página 9</a>`);
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/40">Páginas 40 a 41</a>`);
    // The outline: a plain list indented by level through classes, titles as text, never HTML.
    expect(html).toMatch(/<li class="[^"]*level0[^"]*" data-level="1"><a[^>]*href="\/files\/[^"]+\/pages\/92"[^>]*>Equipamento<\/a>/);
    expect(html).toMatch(/<li class="[^"]*level1[^"]*" data-level="2">/);
    expect(html).toMatch(/<li class="[^"]*level6[^"]*" data-level="9">/);
    expect(html).toContain('Armaduras &lt;b&gt;pesadas&lt;/b&gt;');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    // The actions it allows: Aceitar the one solid pill.
    expect(buttons(html)).toEqual(['Aceitar:solid', 'Reprocessar páginas com falha:default', 'Descartar:danger']);
    expect(html).toContain('name="id" value="0190a0b0-0000-7000-8000-000000000003"');
    expect(html).toContain('<dialog');
    expect(html).toContain('href="/files/0190a0b0-0000-7000-8000-000000000003/pages/1"');

    html = await page('en');
    expect(html).toContain('Quality report');
    expect(html).toContain('3 pages could not be read.');
    expect(html).toContain('Records found');
    expect(html).toMatch(/<span[^>]*>Spell<\/span><span[^>]*>30<\/span>/);
    expect(html).toContain('The records of 10 pages could not be read; their passages were kept.');
    expect(html).toContain('Pages 40 to 41');
    expect(buttons(html)).toEqual(['Accept:solid', 'Reprocess failed pages:default', 'Discard:danger']);
  });

  it('Story 4.4 part B: a type the GM approved is named by its system\'s record type after the core types', async () => {
    const SYSTEM = '0190a0b0-0000-7000-8000-0000000000e1';
    const talento = { id: '0190a0b0-0000-7000-8000-0000000000e2', name: 'Talento', core: null, key: 'talento', origin: null, records: 3, version: 0 };
    const spell = { id: '0190a0b0-0000-7000-8000-0000000000e3', name: 'spell', core: 'spell', key: 'spell', origin: { kind: 'core' }, records: 30, version: 0 };
    const server = await useBackend({
      [MATERIAL]: {
        status: 200,
        body: {
          id: MATERIAL_ID,
          name: 'Livro do Jogador.pdf',
          ...PLACE,
          belonging: { campaign: null, systems: [{ id: SYSTEM, name: 'D&D' }] },
          state: 'ready',
          actions: [],
          pages: reviewPages,
        },
      },
      [REPORT]: {
        status: 200,
        body: { ...report, records: [{ type: 'spell', count: 30 }, { type: 'talento', count: 3 }, { type: 'vantagem', count: 1 }] },
      },
      [`GET /api/v1/systems/${SYSTEM}/record-types?limit=50`]: { status: 200, body: { items: [spell, talento], total: 2 } },
    });
    const html = await page();
    expect(server.calls.map((call) => `${call.method} ${call.url}`)).toContain(`GET /api/v1/systems/${SYSTEM}/record-types?limit=50`);
    expect(html).toMatch(
      /<li><span[^>]*>Magia<\/span><span[^>]*>30<\/span><\/li><li><span[^>]*>Talento<\/span><span[^>]*>3<\/span><\/li><li><span[^>]*>vantagem<\/span><span[^>]*>1<\/span><\/li><\/ul>/,
    );
  });

  it('Story 4.4 part B: a campaign\'s material names an approved type from its campaign\'s system', async () => {
    const SYSTEM = '0190a0b0-0000-7000-8000-0000000000e1';
    const CAMPAIGN = '0190a0b0-0000-7000-8000-0000000000e4';
    const talento = { id: '0190a0b0-0000-7000-8000-0000000000e2', name: 'Talento', core: null, key: 'talento', origin: null, records: 3, version: 0 };
    const server = await useBackend({
      [MATERIAL]: {
        status: 200,
        body: {
          id: MATERIAL_ID,
          name: 'Notas.md',
          ...PLACE,
          belonging: { campaign: { id: CAMPAIGN, name: 'A Coroa Partida', system: { id: SYSTEM, name: 'D&D' } }, systems: [] },
          state: 'ready',
          actions: [],
          pages: reviewPages,
        },
      },
      [REPORT]: { status: 200, body: { ...report, records: [{ type: 'rule', count: 1 }, { type: 'talento', count: 3 }] } },
      [`GET /api/v1/systems/${SYSTEM}/record-types?limit=50`]: { status: 200, body: { items: [talento], total: 1 } },
    });
    const html = await page();
    expect(server.calls.map((call) => `${call.method} ${call.url}`)).toContain(`GET /api/v1/systems/${SYSTEM}/record-types?limit=50`);
    expect(html).toMatch(/<li><span[^>]*>Regra<\/span><span[^>]*>1<\/span><\/li><li><span[^>]*>Talento<\/span><span[^>]*>3<\/span><\/li><\/ul>/);
  });

  it('shows only the actions the material allows: read-only when ready, retry and discard when failed, none while processing', async () => {
    const routes: Record<string, { status: number; body: unknown }> = { [REPORT]: { status: 200, body: { outline: [], unreadable: [], warnings: [{ code: 'report.outline_empty', count: 0 }], records: [] } } };
    const server = await useBackend(routes);
    const answer = (body: Record<string, unknown>) => {
      routes[MATERIAL] = { status: 200, body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, ...body } };
    };

    // Nothing to reprocess.
    answer({ state: 'needs_review', actions: ['accept', 'discard'], pages: { ...reviewPages, unreadable: 0 } });
    let html = await page();
    expect(buttons(html)).toEqual(['Aceitar:solid', 'Descartar:danger']);
    expect(html).toContain('Nenhuma seção foi encontrada no texto.');
    expect(html).not.toContain('Páginas ilegíveis');
    // Story 4.2: a version with no record says so.
    expect(html).toContain('Nenhum registro.');

    // Accepted: the report, read-only, and the pill "pronto". Story 3.4: "Substituir" and "Reprocessar", two plain pills,
    // with no confirmation (nothing is removed).
    answer({ state: 'ready', actions: ['reprocess'], pages: reviewPages });
    html = await page();
    expect(html).toContain('pronto');
    expect(html).toContain('Relatório de qualidade');
    expect(buttons(html)).toEqual(['Substituir:default', 'Reprocessar:default']);
    expect(html).not.toContain('Reprocessar páginas com falha');
    expect(withoutHeader(html)).not.toContain('<dialog');
    expect(html).not.toContain('data-serving');

    // Story 3.4: a new version under review, the ready one serving beside it.
    answer({ state: 'needs_review', actions: ['accept', 'discard'], pages: { ...reviewPages, unreadable: 0 }, serving: { pages: 320, size: 1000 } });
    html = await page();
    expect(html).toContain('A versão anterior (320 páginas) continua em uso enquanto a nova não for aceita.');
    expect(buttons(html)).toEqual(['Aceitar:solid', 'Descartar:danger']);
    answer({ state: 'uploading', actions: [], serving: { pages: 1, size: 1000 } });
    expect(await page()).toContain('A versão anterior (1 página) continua em uso enquanto a nova não for aceita.');
    answer({ state: 'waiting', actions: [], serving: { pages: null, size: null } });
    html = await page();
    expect(html).toContain('A versão anterior continua em uso enquanto a nova não for aceita.');
    expect(buttons(html)).toEqual([]);
    answer({ state: 'processing', actions: [], serving: { pages: 320, size: 1000 } });
    expect(await page('en')).toContain('The previous version (320 pages) stays in use while the new one is not accepted.');

    // Failed: why, then Tentar de novo and Descartar.
    answer({ state: 'failed', failure: 'ingestion.step_failed', actions: ['retry', 'discard'] });
    server.calls.length = 0;
    html = await page();
    expect(html).toContain('Este arquivo não pôde ser processado.');
    expect(html.indexOf('Este arquivo não pôde ser processado.')).toBeLessThan(html.indexOf('Tentar de novo'));
    expect(buttons(html)).toEqual(['Tentar de novo:solid', 'Descartar:danger']);
    expect(html).not.toContain('Relatório de qualidade');
    expect(server.calls.map((call) => call.url)).not.toContain(`/api/v1/materials/${MATERIAL_ID}/report`);

    // Retry impossible: only Descartar.
    answer({ state: 'failed', failure: 'ingestion.password_required', actions: ['discard'] });
    expect(buttons(await page())).toEqual(['Descartar:danger']);

    // Processing (after reprocess or retry) and discarded: no action, no report.
    for (const state of ['processing', 'discarded']) {
      answer({ state, actions: [] });
      html = await page();
      expect(buttons(html), state).toEqual([]);
      expect(html).not.toContain('Relatório de qualidade');
    }
    expect(await page()).toContain('descartado');
  });

  it('Story 9.3: a material refused for its pages names them, the limit and the reset; plain words without the use', async () => {
    const usage = 'GET /api/v1/account/usage';
    const material = (failure: string) => ({
      status: 200,
      body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'failed', failure, actions: ['discard'], pages: { ...reviewPages, total: 30 } },
    });
    const use = (used: number, unlimited = false) => ({
      status: 200,
      body: {
        unlimited,
        fileBytes: 1,
        storage: { value: 1, used: 0, resetsAt: null },
        pages: { value: 500, used, resetsAt: '2027-01-01T03:00:00Z' },
        questions: { value: 50, used: 0, resetsAt: '2026-12-04T03:00:00Z' },
      },
    });
    const routes: Record<string, Reply> = { [MATERIAL]: material('ingestion.page_limit'), [usage]: use(480) };
    const server = await useBackend(routes);
    expect(await page()).toContain(
      'Este material tem 30 páginas e não cabe no limite de 500 páginas por mês (480 já usadas). O limite zera em 1 de jan., 00:00 (horário de Brasília).',
    );
    expect(await page('en')).toContain('This material has 30 pages and does not fit the limit of 500 pages per month (480 already used). The limit resets on Jan 1, 00:00');
    // A later month has room again.
    routes[usage] = use(470);
    expect(await page()).toContain('Agora cabe (470 usadas): tente de novo.');
    // Page processing stopped by an administrator (a limit of 0, Story 9.9): no reset and no advice to split.
    const stopped = use(0);
    routes[usage] = { ...stopped, body: { ...stopped.body, pages: { ...stopped.body.pages, value: 0 } } };
    expect(await page()).toContain('O processamento de páginas está suspenso no momento, então este material não foi processado.');
    expect(await page()).not.toContain('Divida o arquivo');
    // More pages than the whole limit: no reset makes it fit.
    const large = material('ingestion.page_limit');
    routes[MATERIAL] = { ...large, body: { ...large.body, pages: { ...reviewPages, total: 501 } } };
    routes[usage] = use(0);
    expect(await page()).toContain('Este material tem 501 páginas, mais do que o limite de 500 páginas por mês permite em qualquer mês. Divida o arquivo');
    expect(await page('en')).toContain('This material has 501 pages, more than the limit of 500 pages per month allows in any month. Split the file');
    routes[MATERIAL] = { ...large, body: { ...large.body, pages: { ...reviewPages, total: 500 } } };
    routes[usage] = use(1);
    expect(await page()).toContain('não cabe no limite de 500 páginas por mês (1 já usadas)');
    routes[MATERIAL] = large;
    for (const unknown of [use(480, true), problem(503, 'server.unavailable')]) {
      routes[usage] = unknown;
      expect(await page()).toContain('Este material passou do limite de páginas do mês da sua conta.');
    }
    // Another failure reads no use.
    routes[MATERIAL] = material('ingestion.step_failed');
    server.calls.length = 0;
    await page();
    expect(server.calls.map((call) => call.url)).not.toContain('/api/v1/account/usage');
  });

  it('a report that cannot be loaded is a sentence, never a code', async () => {
    await useBackend({
      [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'needs_review', actions: ['accept', 'discard'], pages: reviewPages } },
      [REPORT]: problem(503, 'server.unavailable'),
    });
    const html = await page();
    expect(html).toContain('O serviço está indisponível agora. Tente de novo em instantes.');
    expect(html).not.toContain('server.unavailable');
    expect(buttons(html)).toEqual(['Aceitar:solid', 'Descartar:danger']);
  });

  // Usability pass (2026-11-21): no notice across every page for a material; the bell lists each one that waits.
  it('the signed-in layout lists every material that needs review or failed under the bell, with a link, and counts them', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [MATERIALS]: {
        status: 200,
        body: {
          items: [
            { id: '0190a0b0-0000-7000-8000-000000000007', name: 'Enviando.pdf', state: 'processing', actions: [] },
            { id: '0190a0b0-0000-7000-8000-000000000006', name: 'Bestiário.pdf', state: 'needs_review', actions: ['accept', 'discard'] },
            { id: MATERIAL_ID, name: 'Antigo.pdf', state: 'needs_review', actions: ['accept', 'discard'] },
            { id: '0190a0b0-0000-7000-8000-000000000008', name: 'Scan.pdf', state: 'failed', actions: ['retry', 'discard'] },
          ],
        },
      },
    };
    await useBackend(routes);
    let html = await layoutHtml();
    const bar = (text: string) => text.slice(0, text.indexOf('<main'));
    const column = (text: string) => text.slice(text.indexOf('<main'));
    // Under the bell, before the main column: the ones to review first, then the failed one; each with its link.
    expect(bar(html)).toContain('aria-label="Notificações, 3 novas"');
    expect(bar(html)).toContain('Bestiário.pdf foi lido e precisa de revisão: confira o relatório e aceite para usá-lo nas respostas.');
    expect(bar(html)).toContain('href="/files/0190a0b0-0000-7000-8000-000000000006">Revisar</a>');
    expect(bar(html)).toContain('Antigo.pdf foi lido e precisa de revisão: confira o relatório e aceite para usá-lo nas respostas.');
    expect(bar(html)).toContain('Scan.pdf falhou.');
    expect(bar(html)).toContain('href="/files/0190a0b0-0000-7000-8000-000000000008">Abrir</a>');
    expect(bar(html).indexOf('Antigo.pdf foi lido e precisa de revisão: confira o relatório e aceite para usá-lo nas respostas.')).toBeLessThan(bar(html).indexOf('Scan.pdf falhou.'));
    // Nothing about them across the page, and nothing announced on load.
    expect(column(html)).not.toContain('precisa de revisão');
    expect(html).not.toContain('role="status"');
    // The tray keeps the file in motion alone.
    expect(html).toContain('Enviando.pdf');
    expect(html).not.toContain('data-state="failed"');
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = await layoutHtml();
    expect(bar(html)).toContain('Bestiário.pdf was read and needs review: check the report and accept it to use it in answers.');
    expect(bar(html)).toContain('>Review</a>');
    expect(bar(html)).toContain('Scan.pdf failed.');

    // Accepted (no longer in the tray's states): nothing waits, and the bell counts nothing.
    routes[MATERIALS] = { status: 200, body: { items: [{ id: '0190a0b0-0000-7000-8000-000000000007', name: 'Enviando.pdf', state: 'processing', actions: [] }] } };
    html = await layoutHtml();
    expect(html).toContain('aria-label="Notifications"');
    expect(html).not.toContain('needs review');

    // A campaign that cannot be loaded is still a notice across the page: it is the page's own state.
    routes['GET /api/v1/campaigns/current'] = problem(503, 'server.unavailable');
    routes[MATERIALS] = { status: 200, body: { items: [{ id: MATERIAL_ID, name: 'Antigo.pdf', state: 'needs_review', actions: [] }] } };
    html = await layoutHtml();
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(column(html)).toContain('data-status="danger"');
    expect(column(html)).not.toContain('Antigo.pdf was read and needs review: check the report and accept it to use it in answers.');
    expect(bar(html)).toContain('Antigo.pdf was read and needs review: check the report and accept it to use it in answers.');
  });
});

describe('the indexing notice', () => {
  const CONVERSATION = 'GET /api/v1/conversations/current';
  const conversation = (
    indexing: { remaining: number } | null,
    indexingFailed: { passages: number; retrying: boolean } | null = null,
  ) => ({
    status: 200,
    body: { campaignId: '0190a0b0-0000-7000-8000-000000000002', hasSources: true, indexing, indexingFailed },
  });
  /** The notices of the main column, in order: [status, text, live?]. */
  const notices = (html: string) =>
    [...html.matchAll(/<div ([^>]*)data-status="(\w+)"[^>]*>(.*?)<\/div>/g)].map((match) => [
      match[2],
      match[3]!.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      match[1]!.includes('role="status"'),
    ]);

  it('says how many passages are left, in both languages, with no dismiss control and no live role, on every signed-in page', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [CONVERSATION]: conversation({ remaining: 2000 }),
    };
    const server = await useBackend(routes);
    let html = await layoutHtml(await PlainPage());

    // Matrix row "Indexing": the SRD's 2,000 passages pending.
    expect(notices(html)).toEqual([['warning', 'Atenção Preparando as fontes para busca: faltam 2.000 trechos', false]]);
    expect(html).not.toContain('Dispensar aviso');
    expect(html).not.toContain('role="status"');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    expect(server.calls.find((call) => call.url === '/api/v1/conversations/current')?.headers['x-session-token']).toBe(SESSION);
    // In the main column, before the page.
    expect(html.indexOf('<main')).toBeLessThan(html.indexOf('Preparando as fontes'));
    expect(html.indexOf('Preparando as fontes')).toBeLessThan(html.indexOf('<h1'));
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = await layoutHtml();
    expect(notices(html)).toEqual([['warning', 'Warning Preparing your sources for search: 2,000 passages left', false]]);
    expect(html).not.toContain('Dismiss notice');

    // Matrix row "Two versions": the backend adds them up; the layout shows its number as it is.
    routes[CONVERSATION] = conversation({ remaining: 150 });
    expect(notices(await layoutHtml())).toEqual([['warning', 'Warning Preparing your sources for search: 150 passages left', false]]);

    // Matrix row "Nothing pending": no notice.
    routes[CONVERSATION] = conversation(null);
    html = await layoutHtml();
    expect(notices(html)).toEqual([]);
    expect(html).not.toContain('Preparing your sources');
  });

  it('adds the failure line second: a warning while a retry remains, an error after, also with nothing pending', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [CONVERSATION]: conversation({ remaining: 50 }, { passages: 200, retrying: true }),
    };
    await useBackend(routes);

    // Matrix row "Run fails": both lines, the failure second, neither dismissible nor live.
    let html = await layoutHtml();
    expect(notices(html)).toEqual([
      ['warning', 'Atenção Preparando as fontes para busca: faltam 50 trechos', false],
      ['warning', 'Atenção Não foi possível preparar 200 trechos para busca; nova tentativa em alguns minutos.', false],
    ]);
    expect(html).not.toContain('Dispensar aviso');
    // Nothing pending, a retry to come: the failure line alone.
    routes[CONVERSATION] = conversation(null, { passages: 1, retrying: true });
    expect(notices(await layoutHtml())).toEqual([
      ['warning', 'Atenção Não foi possível preparar 1 trecho para busca; nova tentativa em alguns minutos.', false],
    ]);
    // Matrix row "Retries used": an error line.
    routes[CONVERSATION] = conversation(null, { passages: 200, retrying: false });
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = await layoutHtml();
    expect(notices(html)).toEqual([['danger', 'Error Could not prepare 200 passages for search.', false]]);
    expect(html).not.toContain('Dismiss notice');
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
  });

  it('no conversation (no campaign) or one that cannot be loaded: no notice', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': problem(404, 'request.not_found'),
      [CONVERSATION]: problem(404, 'request.not_found'),
    };
    await useBackend(routes);
    let html = await layoutHtml();
    expect(notices(html)).toEqual([]);
    routes['GET /api/v1/campaigns/current'] = CAMPAIGN;
    routes[CONVERSATION] = problem(503, 'server.unavailable');
    html = await layoutHtml();
    expect(notices(html)).toEqual([]);
  });

  it('stacks the spending notice, a campaign error and the indexing notice, one line each, in that order; a material that needs review is the bell\'s', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': problem(503, 'server.unavailable'),
      [MATERIALS]: { status: 200, body: { items: [{ id: MATERIAL_ID, name: 'Bestiário.pdf', state: 'needs_review', actions: [] }] } },
      [CONVERSATION]: conversation({ remaining: 150 }),
      'GET /api/v1/spending': { status: 200, body: { ceilingReachedUntil: '2027-01-01T00:00:00Z' } },
    };
    await useBackend(routes);
    let html = await layoutHtml();

    expect(notices(html)).toEqual([
      ['warning', 'Atenção O teto de gasto com IA deste mês foi atingido: todas as contas usam o modelo leve até 31 de dez., 21:00 (horário de Brasília), ou até o teto aumentar.', true],
      ['danger', 'Erro O serviço está indisponível agora. Tente de novo em instantes.', true],
      ['warning', 'Atenção Preparando as fontes para busca: faltam 150 trechos', false],
    ]);
    // The first two can be dismissed; the indexing notice cannot.
    expect(html.match(/aria-label="Dispensar aviso"/g)).toHaveLength(2);
    expect(html.indexOf('Dispensar aviso')).toBeLessThan(html.indexOf('O serviço está indisponível agora.'));
    expect(html.lastIndexOf('Dispensar aviso')).toBeGreaterThan(html.indexOf('O serviço está indisponível agora.'));
    expect(html.lastIndexOf('Dispensar aviso')).toBeLessThan(html.indexOf('Preparando as fontes'));
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    // Usability pass: the material that needs review is under the bell, before the main column.
    expect(html.indexOf('Bestiário.pdf foi lido e precisa de revisão: confira o relatório e aceite para usá-lo nas respostas.')).toBeLessThan(html.indexOf('<main'));

    // The campaign loads again: the spending and indexing notices stay.
    routes['GET /api/v1/campaigns/current'] = CAMPAIGN;
    html = await layoutHtml();
    expect(notices(html).map(([status]) => status)).toEqual(['warning', 'warning']);
  });
});

describe('a page beside its extracted text (Story 1.20)', () => {
  const MATERIAL = `GET /api/v1/materials/${MATERIAL_ID}`;
  const at = (page: number) => `GET /api/v1/materials/${MATERIAL_ID}/pages/${page}?ground=review`;
  const route = async (page: string) =>
    renderToStaticMarkup(await PageRoute({ params: Promise.resolve({ id: MATERIAL_ID, page }) }));

  it('a picture page sits beside "Texto extraído", which holds its lines, or says none was extracted', async () => {
    await useBackend({
      [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'needs_review', actions: [] } },
      [at(13)]: {
        status: 200,
        body: {
          page: 13,
          pageTotal: 30,
          picture: { width: 1545, height: 2000 },
          lines: [
            { text: 'Armor', box: [0.1, 0.1, 0.3, 0.125] },
            { text: '<i>Plate</i> | 1,500 gp', box: [0.1, 0.15, 0.6, 0.17] },
          ],
          text: null,
          passages: [],
          outcome: 'read_directly',
        },
      },
      [at(7)]: { status: 200, body: { page: 7, pageTotal: 30, picture: { width: 1545, height: 2000 }, lines: [], text: null, passages: [], outcome: 'unreadable' } },
    });
    let html = await route('13');
    expect(html).toContain('Texto extraído');
    expect(html).toContain('Armor\n&lt;i&gt;Plate&lt;/i&gt; | 1,500 gp</div>');
    expect(html.indexOf('<svg')).toBeLessThan(html.indexOf('Texto extraído'));
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    // A blank scan: its picture, and no text beside it.
    html = await route('7');
    expect(html).toContain('<svg');
    expect(html).toContain('Nenhum texto foi extraído desta página.');
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = await route('7');
    expect(html).toContain('Extracted text');
    expect(html).toContain('No text was extracted from this page.');
  });

  it('an unreadable page whose reading crashed says it could not be opened, with its number and both links', async () => {
    await useBackend({
      [MATERIAL]: { status: 200, body: { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'needs_review', actions: [] } },
      [at(9)]: { status: 200, body: { page: 9, pageTotal: 30, picture: null, lines: [], text: null, passages: [], outcome: 'unreadable' } },
    });
    const html = await route('9');
    expect(html).toContain('Esta página não pôde ser aberta.');
    expect(html).toContain('Página 9 de 30');
    // No page picture: the only drawing left is the arrow of the way back.
    expect(html).not.toContain('<image');
    expect(html).not.toContain('role="group"');
    expect(html).not.toContain('/picture');
    expect(html).not.toContain('Texto extraído');
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/8"`);
    expect(html).toContain(`href="/files/${MATERIAL_ID}/pages/10"`);
  });
});

describe('"Meus Arquivos" and where a material belongs (Story 3.3)', () => {
  const FILES = 'GET /api/v1/materials?state=uploading&state=waiting&state=processing&state=needs_review&state=ready&state=superseded&state=failed&limit=10';
  const SYSTEM = '0190a0b0-0000-7000-8000-000000000001';
  const OTHER_SYSTEM = '0190a0b0-0000-7000-8000-000000000030';
  const IN_CAMPAIGN = { campaign: { id: CAMPAIGN.body.id, name: 'Mesa de sexta', system: { id: SYSTEM, name: 'D&D' } }, systems: [] };
  const pages = { done: 320, total: 320, text: { done: 320, total: 320 }, image: { done: 0, total: 0 }, readDirectly: 320, readByOcr: 0, unreadable: 0, reading: null };
  const files = [
    { id: MATERIAL_ID, name: 'Livro.pdf', state: 'ready', actions: [], version: 1, size: 1234567, pages, belonging: IN_CAMPAIGN, serving: null },
    {
      id: '0190a0b0-0000-7000-8000-000000000006',
      name: 'Bestiário.pdf',
      state: 'needs_review',
      actions: [],
      version: 0,
      size: 2000,
      pages: { ...pages, total: 1 },
      belonging: { campaign: null, systems: [{ id: SYSTEM, name: 'D&D' }, { id: OTHER_SYSTEM, name: 'Pathfinder' }] },
      serving: null,
    },
    { id: '0190a0b0-0000-7000-8000-000000000007', name: 'Solto.md', state: 'uploading', actions: [], version: 0, belonging: { campaign: null, systems: [] }, serving: null },
  ];

  it('lists every material but a discarded one, each with its state, size, pages and place, opening its page', async () => {
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [FILES]: { status: 200, body: { items: files, total: 3 } },
    });
    requestHeaders = { 'x-gmshield-path': '/files' };

    const html = await layoutHtml(await FilesPage());

    expect(html).toMatch(/<h1[^>]*>Meus Arquivos<\/h1>/);
    // "Adicionar Arquivo" is the page's one solid pill, and opens the guided upload.
    expect(html).toMatch(/<main.*<button(?=[^>]*aria-haspopup="dialog")(?=[^>]*data-variant="solid")[^>]*>Adicionar Arquivo<\/button>/s);
    expect(html).toContain('aria-label="Seus arquivos"');
    expect(html).toContain(`href="/files/${MATERIAL_ID}"`);
    expect(html).toMatch(/Livro\.pdf<\/span><span[^>]*><span[^>]*data-state="ready"[^>]*>.*?pronto.*?<span[^>]*>1,2 MB · 320 páginas · Campanha Mesa de sexta<\/span>/s);
    expect(html).toContain('>2 KB · 1 página · D&amp;D e Pathfinder</span>');
    expect(html).toContain('>Sem lugar</span>');
    // Third round of the usability pass: one page says how many files there are; nothing is added by "Carregar mais".
    expect(html).toContain('3 itens');
    expect(html).not.toContain('Carregar mais');
    expect(server.calls.find((call) => `${call.method} ${call.url}` === FILES)?.headers['x-session-token']).toBe(SESSION);
  });

  it('an empty list says so in one sentence, with "Adicionar Arquivo" its only action; a list that cannot load says why', async () => {
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [FILES]: { status: 200, body: { items: [], total: 0 } } });
    let html = await layoutHtml(await FilesPage());
    expect(html).toContain('Os arquivos que você enviar aparecem aqui, com o estado de cada um.');
    expect(html).not.toContain('aria-label="Seus arquivos"');
    await backend!.close();
    await useBackend({ 'GET /api/v1/me': ME, 'GET /api/v1/campaigns/current': CAMPAIGN, [FILES]: problem(503, 'server.unavailable') });
    html = await layoutHtml(await FilesPage());
    expect(html).toContain('O serviço está indisponível agora. Tente de novo em instantes.');
  });

  it('a page the backend left empty (every material on it was leaving) is not the empty sentence while the list has rows', async () => {
    // A material whose every place is being deleted is counted but left out of its page until the deletion is done.
    await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [FILES]: { status: 200, body: { items: [], total: 1 } },
    });
    const html = await layoutHtml(await FilesPage());
    expect(html).not.toContain('Os arquivos que você enviar aparecem aqui');
    expect(html).toContain('aria-label="Seus arquivos"');
    expect(html).toContain('1 item');
  });

  it('a long list is paged: ten files a page, the rows shown of the total, and a page link keeps the address', async () => {
    const twelve = Array.from({ length: 12 }, (_, index) => ({
      ...files[2]!,
      id: `0190a0b0-0000-7000-8000-0000000006${String(index).padStart(2, '0')}`,
      name: `Arquivo ${index + 1}.md`,
    }));
    const server = await useBackend({
      'GET /api/v1/me': ME,
      'GET /api/v1/campaigns/current': CAMPAIGN,
      [FILES]: { status: 200, body: { items: twelve.slice(0, 10), nextCursor: twelve[9]!.id, total: 12 } },
      [`${FILES}&offset=10`]: { status: 200, body: { items: twelve.slice(10), total: 12 } },
    });
    let html = await layoutHtml(await FilesPage());
    expect(html).toContain('1–10 de 12');
    expect(html).toContain('Arquivo 10.md');
    expect(html).not.toContain('Arquivo 11.md');
    // Above the rows and under them: the page is turned without scrolling to the end of the list.
    expect(html).toContain('aria-label="Paginação, acima da lista"');
    expect(html).toContain('aria-label="Paginação"');
    expect([...html.matchAll(/href="\/files\?page=2"/g)].length).toBeGreaterThanOrEqual(3);
    html = await layoutHtml(await FilesPage({ searchParams: Promise.resolve({ page: '2' }) }));
    expect(html).toContain('11–12 de 12');
    expect(html).toContain('Arquivo 12.md');
    expect(html).not.toContain('Arquivo 10.md');
    // One call a page: its size, and its start from the second page on.
    expect(server.calls.map((call) => `${call.method} ${call.url}`).filter((call) => call.includes('state=ready'))).toEqual([FILES, `${FILES}&offset=10`]);
  });

  it('a material page says where it belongs, with "Alterar", reading the campaigns and systems it can be given', async () => {
    const server = await useBackend({
      [`GET /api/v1/materials/${MATERIAL_ID}`]: { status: 200, body: files[0] },
      'GET /api/v1/campaigns?limit=50': { status: 200, body: { items: [{ id: CAMPAIGN.body.id, name: 'Mesa de sexta', system: { id: SYSTEM, name: 'D&D', edition: null }, archived: false }] } },
      'GET /api/v1/systems?limit=50': { status: 200, body: { items: [{ id: SYSTEM, name: 'D&D', edition: null, description: null, version: 0 }] } },
    });
    let html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('aria-labelledby="material-place"');
    expect(html).toContain('>Onde pertence</h2>');
    expect(html).toContain('Na campanha Mesa de sexta, do sistema D&amp;D.');
    expect(html).toMatch(/<button[^>]*data-variant="default"[^>]*>Alterar<\/button>/);
    expect(server.calls.map((call) => `${call.method} ${call.url}`).sort()).toEqual(
      [
        'GET /api/v1/campaigns?limit=50',
        `GET /api/v1/materials/${MATERIAL_ID}`,
        // Story 3.4 part B: what "Excluir" would take, for its confirmation.
        `GET /api/v1/materials/${MATERIAL_ID}/deletion`,
        // Usability pass: a ready material with pages shows its first page beside its facts.
        `GET /api/v1/materials/${MATERIAL_ID}/pages/1?ground=review`,
        // Story 4.4: its pending ontology proposals.
        `GET /api/v1/materials/${MATERIAL_ID}/proposals?limit=10`,
        `GET /api/v1/materials/${MATERIAL_ID}/report`,
        'GET /api/v1/systems?limit=50',
      ].sort(),
    );
    cookieJar['__Host-gmshield-lang'] = 'en';
    html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('In the campaign Mesa de sexta, of the system D&amp;D.');
  });

  it('a material page whose campaigns and systems cannot be loaded says why instead of offering "Alterar"', async () => {
    await useBackend({
      [`GET /api/v1/materials/${MATERIAL_ID}`]: { status: 200, body: files[2] },
      'GET /api/v1/campaigns?limit=50': problem(503, 'server.unavailable'),
      'GET /api/v1/systems?limit=50': problem(503, 'server.unavailable'),
    });
    const html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('Em nenhum lugar: nenhuma pergunta usa este arquivo.');
    expect(html).not.toMatch(/>Alterar<\/button>/);
    expect(html).toMatch(/aria-labelledby="material-place".*O serviço está indisponível agora\. Tente de novo em instantes\./s);
  });

  it('a material in two systems lists its pending proposals after the report, each naming its system, paged (Story 4.4)', async () => {
    const proposal = (index: number) => ({
      id: `0190a0b0-0000-7000-8000-0000000008${String(index).padStart(2, '0')}`,
      systemId: index % 2 === 0 ? SYSTEM : OTHER_SYSTEM,
      materialId: MATERIAL_ID,
      materialName: 'Livro.pdf',
      kind: 'record_type',
      name: `Talento ${index}`,
      definition: null,
      examples: [{ page: 40 + index, quote: `Talento ${index} do livro` }],
      state: 'pending',
      version: 0,
    });
    const core = (n: number) => ({
      id: `0190a0b0-0000-7000-8000-0000000009${String(n).padStart(2, '0')}`,
      name: `tipo ${n}`,
      core: null,
      key: `tipo_${n}`,
      origin: { kind: 'proposal', proposalId: null, materialId: null, materialName: null },
      records: 0,
      version: 0,
    });
    const routes = (total: number) => ({
      [`GET /api/v1/materials/${MATERIAL_ID}`]: { status: 200, body: { ...files[1]!, id: MATERIAL_ID } },
      'GET /api/v1/campaigns?limit=50': { status: 200, body: { items: [] } },
      'GET /api/v1/systems?limit=50': {
        status: 200,
        body: {
          items: [
            { id: SYSTEM, name: 'D&D', edition: null, description: null, version: 0 },
            { id: OTHER_SYSTEM, name: 'Pathfinder', edition: null, description: null, version: 0 },
          ],
        },
      },
      [`GET /api/v1/materials/${MATERIAL_ID}/proposals?limit=10`]: {
        status: 200,
        body: { items: total === 0 ? [] : Array.from({ length: 10 }, (_, index) => proposal(index)), total },
      },
      ...Object.fromEntries(
        [SYSTEM, OTHER_SYSTEM].flatMap((system) => [
          [`GET /api/v1/systems/${system}/record-types?limit=50`, { status: 200, body: { items: Array.from({ length: 50 }, (_, n) => core(n)), total: 51 } }],
          [`GET /api/v1/systems/${system}/record-types?limit=50&offset=50`, { status: 200, body: { items: [core(50)], total: 51 } }],
          [`GET /api/v1/systems/${system}/terms?limit=50`, { status: 200, body: { items: [], total: 0 } }],
        ]),
      ),
    });
    const server = await useBackend(routes(12));
    const html = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(html).toContain('>Propostas de ontologia</h2>');
    expect(html).toContain('Talento 1');
    expect(html).toContain('De Livro.pdf, em Pathfinder');
    expect(html).toContain('De Livro.pdf, em D&amp;D');
    expect(html).toContain('«Talento 1 do livro», p. 41');
    for (const pill of ['Aprovar', 'Renomear', 'Mesclar', 'Rejeitar']) {
      expect(html).toContain(`>${pill}</button>`);
    }
    expect(html).toContain(`href="/files/${MATERIAL_ID}?proposals=2"`);
    // Clarity pass (2026-12-12): a notice under the page's actions says how many the file proposed and leads to them,
    // before the report; above the list, what they are and "Como funciona?".
    const notice = 'Este arquivo propôs 12 tipos de registro e termos novos para o sistema. Você decide quando quiser.';
    expect(html).toContain(notice);
    expect(html).toContain('href="#material-proposals">Ver as propostas</a>');
    expect(html.indexOf(notice)).toBeLessThan(html.indexOf('id="material-proposals"'));
    expect(html).toContain('que o GMshield encontrou neste arquivo e o sistema ainda não tem.');
    expect(html).toMatch(/<button[^>]*data-guide="proposals-help"[^>]*aria-describedby="material-proposals"[^>]*>.*?Como funciona\?<\/button>/);
    // The merge choices read every page of the system's record types.
    expect(server.calls.map((call) => `${call.method} ${call.url}`)).toContain(`GET /api/v1/systems/${SYSTEM}/record-types?limit=50&offset=50`);

    await backend?.close();
    await useBackend(routes(0));
    const none = renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
    expect(none).not.toContain('Propostas de ontologia');
    expect(none).not.toContain('Este arquivo propôs');
    expect(none).not.toContain('Como funciona?');
  });
});

describe('deleting a material and its previous versions on its page (Story 3.4 part B)', () => {
  const MATERIAL = `GET /api/v1/materials/${MATERIAL_ID}`;
  const DELETION = `GET /api/v1/materials/${MATERIAL_ID}/deletion`;
  const ready = { id: MATERIAL_ID, name: 'Livro.pdf', ...PLACE, state: 'waiting', actions: [] };
  const page = async (language?: 'en') => {
    if (language === undefined) {
      delete cookieJar['__Host-gmshield-lang'];
    } else {
      cookieJar['__Host-gmshield-lang'] = language;
    }
    return renderToStaticMarkup(await MaterialPage({ params: Promise.resolve({ id: MATERIAL_ID }) }));
  };
  const header = (html: string) => /<header[^>]*>.*?<\/header>/s.exec(html)?.[0] ?? '';

  it('"Excluir" is a danger pill in the header, whose confirmation names the file, its versions and pages', async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      [MATERIAL]: { status: 200, body: ready },
      [DELETION]: { status: 200, body: { versions: 2, pages: 640 } },
    };
    const server = await useBackend(routes);
    let html = await page();
    expect(header(html)).toMatch(/<button[^>]*data-variant="danger"[^>]*>Excluir<\/button>/);
    expect(header(html)).toContain('Excluir «Livro.pdf»?');
    expect(header(html)).toContain('Vão junto: 2 versões e 640 páginas lidas, com as imagens e o texto extraído.');
    expect(header(html)).toContain('>Excluir arquivo</button>');
    expect(server.calls.find((call) => `${call.method} ${call.url}` === DELETION)?.headers['x-session-token']).toBe(SESSION);
    expect(html).not.toMatch(/<[^>]+\sstyle=/);
    html = await page('en');
    expect(header(html)).toMatch(/<button[^>]*data-variant="danger"[^>]*>Delete<\/button>/);
    expect(header(html)).toContain('Going with it: 2 versions and 640 pages read,');

    // Without the counts, the confirmation names what goes in words.
    routes[DELETION] = problem(503, 'server.unavailable');
    html = await page();
    expect(header(html)).toContain('Vão junto todas as versões deste arquivo e as páginas lidas delas,');
    expect(html).not.toContain('server.unavailable');
  });

  it('"Versões anteriores" lists the superseded versions, newest first, each with "Remover"; no card without any', async () => {
    const routes: Record<string, { status: number; body: unknown }> = { [MATERIAL]: { status: 200, body: ready } };
    await useBackend(routes);
    let html = await page();
    expect(html).not.toContain('Versões anteriores');

    routes[MATERIAL] = {
      status: 200,
      body: {
        ...ready,
        superseded: [
          { id: '0190a0b0-0000-7000-8000-00000000000b', createdAt: '2026-11-15T14:00:00Z', pages: 320, size: 134217728 },
          { id: '0190a0b0-0000-7000-8000-00000000000a', createdAt: '2026-11-10T14:00:00Z', pages: null, size: null },
        ],
      },
    };
    html = await page();
    expect(html).toContain('>Versões anteriores</h2>');
    expect(html).toContain('Enviada em 15 de nov. de 2026 · 320 páginas · 134,2 MB');
    expect(html.indexOf('15 de nov. de 2026')).toBeLessThan(html.indexOf('10 de nov. de 2026'));
    expect(html.match(/<button[^>]*data-variant="danger"[^>]*>Remover<\/button>/g)).toHaveLength(2);
    // After "Onde pertence", in the facts.
    expect(html.indexOf('aria-labelledby="material-place"')).toBeLessThan(html.indexOf('Versões anteriores'));
    expect(html).toContain('Remover esta versão?');
    html = await page('en');
    expect(html).toContain('>Previous versions</h2>');
    expect(html).toContain('Uploaded on Nov 10, 2026');

    // A backend before 1.24.0 sends no `superseded`: no card.
    routes[MATERIAL] = { status: 200, body: Object.fromEntries(Object.entries(ready).filter(([key]) => key !== 'superseded')) };
    expect(await page()).not.toContain('Versões anteriores');
  });
});

describe("a record type's records and a record's page (Story 4.3)", () => {
  const SYSTEM_ID = '0190a0b0-0000-7000-8000-000000000001';
  const TYPE_ID = '0190a0b0-0000-7000-8000-000000000601';
  const RECORD_ID = '0190a0b0-0000-7000-8000-000000000700';
  const VERSION_ID = '0190a0b0-0000-7000-8000-000000000071';
  const SYSTEM = `GET /api/v1/systems/${SYSTEM_ID}`;
  const TYPE = `GET /api/v1/record-types/${TYPE_ID}`;
  const RECORDS = `GET /api/v1/record-types/${TYPE_ID}/records?limit=10`;
  const RECORD = `GET /api/v1/systems/${SYSTEM_ID}/records/${RECORD_ID}`;
  const systemBody = { status: 200, body: { id: SYSTEM_ID, name: 'D&D', edition: '5.2.1', description: null, version: 0 } };
  const typeBody = { status: 200, body: { id: TYPE_ID, name: 'spell', core: 'spell', records: 12, version: 0 } };
  /** Twelve spells: a first page of ten; the eleventh and twelfth on page 2. */
  const spells = Array.from({ length: 12 }, (_, index) => ({
    id: `0190a0b0-0000-7000-8000-0000000007${String(index + 10).padStart(2, '0')}`,
    name: index === 0 ? 'Bola de Fogo' : `Magia ${index}`,
    materialName: 'Livro do Jogador.pdf',
    page: 240 + index,
  }));
  const record: GameRecord = {
    id: RECORD_ID,
    name: 'Bola de Fogo',
    recordType: { id: TYPE_ID, core: 'spell', key: 'spell', name: 'spell' },
    fields: [
      { name: 'Nível', value: '3' },
      { name: 'Alcance', value: '45 metros' },
      { name: 'Componentes', value: 'V, S, M <guano>' },
    ],
    references: [
      {
        versionId: VERSION_ID,
        materialName: 'Livro do Jogador.pdf',
        sectionPath: ['Magias', 'Bola de Fogo'],
        page: 241,
        passageIds: ['0190a0b0-0000-7000-8000-000000000801'],
      },
      { versionId: VERSION_ID, materialName: 'Livro do Jogador.pdf', sectionPath: [], page: 242, passageIds: ['0190a0b0-0000-7000-8000-000000000802'] },
    ],
    version: 3,
  };
  const language = (chosen?: 'en') => {
    if (chosen === undefined) {
      delete cookieJar['__Host-gmshield-lang'];
    } else {
      cookieJar['__Host-gmshield-lang'] = chosen;
    }
  };
  const list = async (query: Record<string, string> = {}, chosen?: 'en') => {
    language(chosen);
    return renderToStaticMarkup(
      await RecordTypePage({ params: Promise.resolve({ id: SYSTEM_ID, typeId: TYPE_ID }), searchParams: Promise.resolve(query) }),
    );
  };
  const page = async (chosen?: 'en') => {
    language(chosen);
    return renderToStaticMarkup(await RecordPage({ params: Promise.resolve({ id: SYSTEM_ID, recordId: RECORD_ID }) }));
  };
  const notFoundOf = (run: () => Promise<unknown>) =>
    run().then(
      () => null,
      (error: unknown) => String((error as { digest?: unknown }).digest ?? ''),
    );

  it("lists a type's records a page at a time, each with its material and page and opening its record, the type's name the title", async () => {
    const server = await useBackend({
      [SYSTEM]: systemBody,
      [TYPE]: typeBody,
      [RECORDS]: { status: 200, body: { items: spells.slice(0, 10), total: 12 } },
      [`GET /api/v1/record-types/${TYPE_ID}/records?limit=10&offset=10`]: { status: 200, body: { items: spells.slice(10), total: 12 } },
    });
    let html = await list();
    expect(server.calls.find((call) => `${call.method} ${call.url}` === RECORDS)?.headers['x-session-token']).toBe(SESSION);
    expect(html).toMatch(/<h1[^>]*>Magia<\/h1>/);
    expect(html).toMatch(new RegExp(`<a[^>]*href="/systems/${SYSTEM_ID}\\?tab=records"[^>]*>(<svg.*?</svg>)?D&amp;D</a>`));
    expect(html).toContain('aria-label="Registros deste tipo"');
    expect(html).toContain(`href="/systems/${SYSTEM_ID}/records/${spells[0]!.id}"`);
    expect(html).toContain('Bola de Fogo');
    expect(html).toContain('Livro do Jogador.pdf, p. 240');
    expect(html).not.toContain('Magia 10');
    expect(html).toContain('1–10 de 12');
    expect(html).toContain(`href="/systems/${SYSTEM_ID}/record-types/${TYPE_ID}?page=2"`);
    // The "Exibição" menu of the list.
    expect(html).toContain('Exibição');
    html = await list({ page: '2' });
    expect(html).toContain('Magia 11');
    expect(html).not.toContain('Bola de Fogo');
    html = await list({}, 'en');
    expect(html).toMatch(/<h1[^>]*>Spell<\/h1>/);
    expect(html).toContain('aria-label="Records of this type"');
    expect(html).toContain('Livro do Jogador.pdf, p. 240');
  });

  it('says in one sentence where records come from when the type has none, with no action', async () => {
    await useBackend({ [SYSTEM]: systemBody, [TYPE]: typeBody, [RECORDS]: { status: 200, body: { items: [], total: 0 } } });
    let html = await list();
    expect(html).toContain('Os registros aparecem aqui quando um material deste sistema ou das suas campanhas é aceito.');
    expect(html).not.toContain('Registros deste tipo');
    expect(html).not.toMatch(/<button|class="[^"]*pill/);
    html = await list({}, 'en');
    expect(html).toContain('Records appear here once a material of this system or of its campaigns is accepted.');
  });

  it("another owner's or an unknown system or type is the single not-found page; another failure is a notice", async () => {
    const routes: Record<string, { status: number; body: unknown }> = {
      [SYSTEM]: systemBody,
      [TYPE]: problem(404, 'request.not_found'),
    };
    await useBackend(routes);
    const run = () => RecordTypePage({ params: Promise.resolve({ id: SYSTEM_ID, typeId: TYPE_ID }), searchParams: Promise.resolve({}) });
    expect(await notFoundOf(run)).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    routes[TYPE] = typeBody;
    routes[SYSTEM] = problem(404, 'request.not_found');
    expect(await notFoundOf(run)).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    routes[SYSTEM] = systemBody;
    routes[RECORDS] = problem(503, 'server.unavailable');
    const html = await list();
    expect(html).toContain('role="status"');
    expect(html).not.toContain('server.unavailable');
    expect(html).toMatch(/<h1[^>]*>Magia<\/h1>/);
  });

  it("shows a record's name under its type, its fields as a two-column list closed by a rule, then its references", async () => {
    const server = await useBackend({ [RECORD]: { status: 200, body: record } });
    let html = await page();
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(html).toMatch(/<h1[^>]*>Bola de Fogo<\/h1>/);
    // The record type is the way back to its list.
    expect(html).toMatch(new RegExp(`<a[^>]*href="/systems/${SYSTEM_ID}/record-types/${TYPE_ID}"[^>]*>(<svg.*?</svg>)?Magia</a>`));
    // The fields in stored order, each name beside its value; the value is text, never HTML.
    expect(html).toMatch(/<dl class="[^"]*details[^"]*" aria-label="Campos">/);
    expect([...html.matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g)].map((match) => `${match[1]}=${match[2]}`)).toEqual([
      'Nível=3',
      'Alcance=45 metros',
      'Componentes=V, S, M &lt;guano&gt;',
    ]);
    expect(html).toMatch(/<\/dl><hr class="[^"]*rule[^"]*"\/>/);
    // Then the references, each a button that opens its page.
    expect(html.indexOf('<hr')).toBeLessThan(html.indexOf('Fontes'));
    expect(html).toContain('Livro do Jogador.pdf, Magias › Bola de Fogo, p. 241</button>');
    expect(html).toContain('Livro do Jogador.pdf, p. 242</button>');
    // The two references' source views, and "Excluir"'s confirmation (Story 4.5 part B).
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(3);
    // Story 4.5: "Corrigir" under the fields, before the references; the form opens only when chosen.
    expect(html).toMatch(/<button[^>]*>Corrigir<\/button>/);
    expect(html.indexOf('<hr')).toBeLessThan(html.indexOf('>Corrigir<'));
    expect(html.indexOf('>Corrigir<')).toBeLessThan(html.indexOf('Fontes'));
    expect(html).not.toContain('<form');
    // Story 4.5 part B: "Excluir", a danger pill, beside "Corrigir"; its confirmation is closed.
    expect(html).toMatch(/<button[^>]*data-variant="danger"[^>]*>Excluir<\/button>/);
    expect(html.indexOf('>Corrigir<')).toBeLessThan(html.indexOf('>Excluir<'));
    expect(html.indexOf('>Excluir<')).toBeLessThan(html.indexOf('Fontes'));
    expect(html).not.toMatch(/<dialog[^>]* open/);
    // The system's record types are read for the form's type select.
    expect(server.calls.some((call) => call.url.startsWith(`/api/v1/systems/${SYSTEM_ID}/record-types`))).toBe(true);
    html = await page('en');
    expect(html).toMatch(/<button[^>]*>Correct<\/button>/);
    expect(html).toContain('aria-label="Fields"');
    expect(html).toContain('Sources');
    expect(html).toMatch(/>(<svg.*?<\/svg>)?Spell<\/a>/);
  });

  it('a record without fields shows no empty list and no rule', async () => {
    await useBackend({ [RECORD]: { status: 200, body: { ...record, fields: [] } } });
    const html = await page();
    expect(html).not.toContain('<dl');
    expect(html).not.toContain('<hr');
    expect(html).toContain('Fontes');
  });

  it("a record the system does not show is the single not-found page; another failure is a notice", async () => {
    const routes: Record<string, { status: number; body: unknown }> = { [RECORD]: problem(404, 'request.not_found') };
    await useBackend(routes);
    expect(await notFoundOf(() => RecordPage({ params: Promise.resolve({ id: SYSTEM_ID, recordId: RECORD_ID }) }))).toMatch(
      /^NEXT_HTTP_ERROR_FALLBACK;404/,
    );
    routes[RECORD] = problem(503, 'server.unavailable');
    const html = await page();
    expect(html).toContain('role="status"');
    expect(html).not.toContain('server.unavailable');
    expect(html).not.toContain('Bola de Fogo');
  });
});

describe("a search's record result, opened in the campaign's context (Story 4.3 part B)", () => {
  const CAMPAIGN_ID = '0190a0b0-0000-7000-8000-000000000002';
  const TYPE_ID = '0190a0b0-0000-7000-8000-000000000603';
  const RECORD_ID = '0190a0b0-0000-7000-8000-000000000710';
  const VERSION_ID = '0190a0b0-0000-7000-8000-000000000071';
  const SEARCH_ID = '0190a0b0-0000-7000-8000-000000000072';
  const MATERIAL_ID = '0190a0b0-0000-7000-8000-000000000061';
  const CURRENT = 'GET /api/v1/campaigns/current';
  const RECORD = `GET /api/v1/campaigns/${CAMPAIGN_ID}/records/${RECORD_ID}`;
  const record: GameRecord = {
    id: RECORD_ID,
    name: 'Vorpal Sword',
    recordType: { id: TYPE_ID, core: 'item', key: 'item', name: 'item' },
    fields: [
      { name: 'Raridade', value: 'Lendária' },
      { name: 'Sintonização', value: 'Sim' },
    ],
    references: [
      {
        versionId: VERSION_ID,
        materialName: 'Guia do Mestre.pdf',
        sectionPath: ['Itens mágicos'],
        page: 209,
        passageIds: ['0190a0b0-0000-7000-8000-000000000811'],
      },
    ],
    version: 0,
  };
  const query = { q: 'vorpal sword', s: SEARCH_ID, tier: 'system', material: MATERIAL_ID, type: 'item', page: '2' };
  const page = async (search: Record<string, string> = query, chosen?: 'en') => {
    if (chosen === undefined) {
      delete cookieJar['__Host-gmshield-lang'];
    } else {
      cookieJar['__Host-gmshield-lang'] = chosen;
    }
    return renderToStaticMarkup(await SearchRecordPage({ params: Promise.resolve({ recordId: RECORD_ID }), searchParams: Promise.resolve(search) }));
  };
  const notFoundOf = (run: () => Promise<unknown>) =>
    run().then(
      () => null,
      (error: unknown) => String((error as { digest?: unknown }).digest ?? ''),
    );

  it("reads the record from the current campaign and shows its name, its type, its fields closed by a rule and its references, with the way back to the same search", async () => {
    const server = await useBackend({ [CURRENT]: CAMPAIGN, [RECORD]: { status: 200, body: record } });
    let html = await page();
    expect(server.calls.find((call) => `${call.method} ${call.url}` === RECORD)?.headers['x-session-token']).toBe(SESSION);
    expect(html).toMatch(/<h1[^>]*>Vorpal Sword<\/h1>/);
    // Its record type under the name, by this interface's own word for the core key.
    expect(html).toMatch(/<p[^>]*>Item<\/p>/);
    // The way back is the search it came from: its query, stored search, filters and page, labelled with its title.
    const back = `/search?q=vorpal+sword&amp;s=${SEARCH_ID}&amp;tier=system&amp;material=${MATERIAL_ID}&amp;type=item&amp;page=2`;
    expect(html).toMatch(new RegExp(`<a[^>]*href="${back.replace(/[?+]/g, '\\$&')}"[^>]*>(<svg.*?</svg>)?Busca</a>`));
    expect([...html.matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g)].map((match) => `${match[1]}=${match[2]}`)).toEqual([
      'Raridade=Lendária',
      'Sintonização=Sim',
    ]);
    expect(html).toMatch(/<\/dl><hr class="[^"]*rule[^"]*"\/>/);
    expect(html).toContain('Guia do Mestre.pdf, Itens mágicos, p. 209</button>');
    expect(html).toContain('aria-haspopup="dialog"');
    // Story 4.5: the record is corrected here too, its types the campaign's system's; part B: and deleted.
    expect(html).toMatch(/<button[^>]*>Corrigir<\/button>/);
    expect(html).toMatch(/<button[^>]*data-variant="danger"[^>]*>Excluir<\/button>/);
    expect(server.calls.some((call) => call.url.startsWith(`/api/v1/systems/${CAMPAIGN.body.system.id}/record-types`))).toBe(true);
    // In English.
    html = await page(query, 'en');
    expect(html).toMatch(/<p[^>]*>Item<\/p>/);
    expect(html).toMatch(/>(<svg.*?<\/svg>)?Search<\/a>/);
    expect(html).toContain('aria-label="Fields"');
    expect(html).toContain('Sources');
    // With no search in the address, the way back is the search page itself; an address that cannot be one is left out
    // (Story 4.4 part B: any key's text is kept, so only a value that is no key goes).
    html = await page({ q: '', s: 'nope', type: 'Dragon!' });
    expect(html).toMatch(/<a[^>]*href="\/search"[^>]*>(<svg.*?<\/svg>)?Busca<\/a>/);
    html = await page({ q: '', s: 'nope', type: 'talento' });
    expect(html).toMatch(/<a[^>]*href="\/search\?type=talento"[^>]*>(<svg.*?<\/svg>)?Busca<\/a>/);
  });

  it('Story 10.4: a record of the sample campaign is read-only, its references given the attribution; another campaign\'s are not', async () => {
    const sample = { status: 200, body: { ...CAMPAIGN.body, sample: true } };
    await useBackend({ [CURRENT]: sample, [RECORD]: { status: 200, body: record } });
    const html = await page();
    expect(html).toMatch(/<h1[^>]*>Vorpal Sword<\/h1>/);
    expect([...html.matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g)]).toHaveLength(2);
    expect(html).not.toMatch(/<button[^>]*>Corrigir<\/button>/);
    expect(html).not.toMatch(/<button[^>]*>Excluir<\/button>/);
    expect(html).toContain('Guia do Mestre.pdf, Itens mágicos, p. 209</button>');
    const attributions = async (): Promise<unknown[]> => {
      const tree = await SearchRecordPage({ params: Promise.resolve({ recordId: RECORD_ID }), searchParams: Promise.resolve(query) });
      const found: unknown[] = [];
      const visit = (node: unknown): void => {
        if (Array.isArray(node)) {
          node.forEach(visit);
        } else if (typeof node === 'object' && node !== null && 'props' in node) {
          const element = node as { props: { children?: unknown } & Record<string, unknown> };
          if ('references' in element.props) {
            found.push(element.props.attribution);
          }
          visit(element.props.children);
        }
      };
      visit(tree);
      return found;
    };
    expect(await attributions()).toEqual([translator('pt-BR')('sample.attribution')]);
    await backend?.close();
    await useBackend({ [CURRENT]: CAMPAIGN, [RECORD]: { status: 200, body: record } });
    expect(await attributions()).toEqual([undefined]);
  });

  it('Story 5.5 part B: "Relacionados", before "Fontes", links the campaign\'s related artifacts with their type; none shows nothing', async () => {
    const CRYPT = '0190a0b0-0000-7000-8000-000000000900';
    await useBackend({
      [CURRENT]: CAMPAIGN,
      [RECORD]: { status: 200, body: { ...record, related: [{ artifactId: CRYPT, name: 'Cripta', recordType: 'encounter' }] } },
    });
    let html = await page();
    const related = html.indexOf('>Relacionados</h2>');
    expect(related).toBeGreaterThan(-1);
    expect(html.indexOf('>Fontes</h2>')).toBeGreaterThan(related);
    expect(html).toContain('aria-label="Artefatos relacionados"');
    expect(html).toMatch(
      new RegExp(`<a[^>]*href="/campaigns/${CAMPAIGN_ID}/artifacts/${CRYPT}"[^>]*>Cripta</a><span[^>]*> · Encontro</span>`),
    );
    html = await page(query, 'en');
    expect(html).toContain('>Related</h2>');
    // An empty list, and a backend before contract 1.51.0 (no field), show no section.
    await backend?.close();
    await useBackend({ [CURRENT]: CAMPAIGN, [RECORD]: { status: 200, body: { ...record, related: [] } } });
    html = await page();
    expect(html).not.toContain('Relacionados');
    expect(html).toContain('>Fontes</h2>');
    await backend?.close();
    await useBackend({ [CURRENT]: CAMPAIGN, [RECORD]: { status: 200, body: record } });
    html = await page();
    expect(html).not.toContain('Relacionados');
  });

  it('a record outside the campaign\'s scope, or no current campaign, is the single not-found page; another failure is a notice', async () => {
    const routes: Record<string, { status: number; body: unknown }> = { [CURRENT]: CAMPAIGN, [RECORD]: problem(404, 'request.not_found') };
    await useBackend(routes);
    const run = () => SearchRecordPage({ params: Promise.resolve({ recordId: RECORD_ID }), searchParams: Promise.resolve(query) });
    expect(await notFoundOf(run)).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    routes[CURRENT] = problem(404, 'request.not_found');
    expect(await notFoundOf(run)).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    routes[CURRENT] = CAMPAIGN;
    routes[RECORD] = problem(503, 'server.unavailable');
    const html = await page();
    expect(html).toContain('role="status"');
    expect(html).not.toContain('server.unavailable');
    expect(html).not.toContain('Vorpal Sword');
    // The way back to the search stays.
    expect(html).toMatch(/>(<svg.*?<\/svg>)?Busca<\/a>/);
  });
});
