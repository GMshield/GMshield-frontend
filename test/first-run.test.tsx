// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Story 10.5: the first-run guidance on the conversation screens, its Server Actions, and the Account page's "Guia de
 * início" card. One test (or more) per row of the spec's matrix the frontend sees, and the older backend that sends no
 * `firstRun`.
 */
let cookieJar: Record<string, string> = {};
const setCookie = vi.fn();
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: (...args: unknown[]) => setCookie(...args),
  }),
}));
// The pages' client parts ask for the router; outside Next.js there is none.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));
const refresh = vi.fn();
const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ refresh: () => refresh(), revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const { renderToStaticMarkup } = await import('react-dom/server');
const { default: QuestionsPage } = await import('@/app/(signed-in)/questions/page');
const { default: NewQuestionsConversationPage } = await import('@/app/(signed-in)/questions/new/page');
const { default: RulesPage } = await import('@/app/(signed-in)/rules/page');
const { default: NewRulesConversationPage } = await import('@/app/(signed-in)/rules/new/page');
const { default: AccountPage } = await import('@/app/(signed-in)/account/page');
const {
  createFirstCampaignAction,
  createFirstSystemAction,
  finishFirstRunAction,
  openSampleFromFirstRunAction,
  reopenFirstRunAction,
  skipFirstRunAction,
} = await import('@/app/(signed-in)/first-run-actions');
const { FILE_STATES } = await import('@/server/materials');
const { FLASH_COOKIE, flashFrom } = await import('@/flash-cookie');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;
type Reply = Parameters<typeof startScripted>[0][string];

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const CREDENTIAL = 'configured-service-credential-0123456789';
const ACCOUNT_ID = '0190a0b0-0000-7000-8000-000000000001';
const SYSTEM_ID = '0190a0b0-0000-7000-8000-000000000030';
const CAMPAIGN_ID = '0190a0b0-0000-7000-8000-000000000040';
const SAMPLE_SYSTEM = '0190a0b0-0000-7000-8000-000000000060';
const SAMPLE_CAMPAIGN = '0190a0b0-0000-7000-8000-000000000061';
const MATERIAL_ID = '0190a0b0-0000-7000-8000-000000000050';

const ME = 'GET /api/v1/me';
const SYSTEMS = 'GET /api/v1/systems?limit=2';
const CAMPAIGNS = 'GET /api/v1/campaigns?limit=2';
const MATERIALS = `GET /api/v1/materials?${FILE_STATES.filter((state) => state !== 'failed').map((state) => `state=${state}`).join('&')}&limit=1`;
const FAILED = 'GET /api/v1/materials?state=failed&limit=1';
const PREFERENCES = 'PATCH /api/v1/account/preferences';
const SAMPLE = 'POST /api/v1/sample-library';

const me = (firstRun?: string): Reply => ({
  status: 200,
  body: { id: ACCOUNT_ID, username: 'mestre_ana', administrator: false, termsAccepted: true, ...(firstRun === undefined ? {} : { firstRun }) },
});
const page = (items: unknown[]): Reply => ({ status: 200, body: { items, total: items.length } });
const system = (id: string, name: string, sample = false) => ({ id, name, edition: null, description: null, version: 0, sample });
const campaign = (id: string, name: string, sample = false) => ({
  id,
  name,
  system: { id: sample ? SAMPLE_SYSTEM : SYSTEM_ID, name: 'Sistema sem nome', edition: null },
  archived: false,
  sample,
});
const material = { id: MATERIAL_ID, name: 'Livro do Jogador.pdf', state: 'processing' };
const FAILED_ID = '0190a0b0-0000-7000-8000-000000000051';

let backend: Scripted | undefined;
async function withBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  return backend;
}

/** The guidance's data: `done` steps of the three, in order, with the sample library's system and campaign beside them. */
function progress(done: 0 | 1 | 2 | 3): Parameters<typeof startScripted>[0] {
  return {
    [ME]: me('open'),
    [SYSTEMS]: page(done >= 1 ? [system(SYSTEM_ID, 'Sistema sem nome'), system(SAMPLE_SYSTEM, 'D&D SRD 5.2.1 (exemplo)', true)] : [system(SAMPLE_SYSTEM, 'D&D SRD 5.2.1 (exemplo)', true)]),
    [CAMPAIGNS]: page(done >= 2 ? [campaign(CAMPAIGN_ID, 'Primeira campanha')] : [campaign(SAMPLE_CAMPAIGN, 'Exemplo', true)]),
    [MATERIALS]: page(done >= 3 ? [material] : []),
  };
}

function problem(status: number, code: string, params: Record<string, number> = {}): Reply {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params, traceId: 't' } };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

/** The digest a `redirect()` call threw, or null when the call returned. */
async function thrownDigest(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    const digest = String((error as { digest?: unknown }).digest ?? '');
    if (digest === '') {
      throw error;
    }
    return digest;
  }
}

/** The toast the last action left, from its flash cookie. */
function flashed() {
  const call = setCookie.mock.calls.at(-1) as [string, string] | undefined;
  expect(call?.[0]).toBe(FLASH_COOKIE);
  return flashFrom(call![1]);
}

const query = () => Promise.resolve({});
/** The solid pills of a page: links or buttons whose variant is solid. */
const solids = (html: string) => [...html.matchAll(/<(a|button)[^>]*data-variant="solid"[^>]*>(.*?)<\/\1>/g)].map((match) => match[2]);
const steps = (html: string) => [...html.matchAll(/<li[^>]*data-state="(open|done)"[^>]*data-first-run-step="(\d)"/g)].map((match) => `${match[2]}:${match[1]}`);
const calls = (server: Scripted) => server.calls.map((call) => `${call.method} ${call.url}`);

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
  setCookie.mockClear();
  refresh.mockClear();
  revalidatePath.mockClear();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('the guidance on the conversation screens', () => {
  it('first sign-in: a new account with nothing yet sees three steps, step 1 with the suggested name, in both languages', async () => {
    await withBackend(progress(0));
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      cookieJar['__Host-gmshield-lang'] = language;
      const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

      expect(html).toContain(`<h1`);
      expect(html).toContain(`>${messages.firstRun.title}</h1>`);
      expect(html).toContain(messages.firstRun.lead);
      expect(html).toContain(`aria-label="${messages.firstRun.steps}"`);
      expect(steps(html)).toEqual(['1:open', '2:open', '3:open']);
      expect(html).toContain(`value="${messages.firstRun.system.suggested}"`);
      expect(html).toContain(`>${messages.firstRun.system.name}</label>`);
      expect(html).toContain(messages.firstRun.campaign.locked);
      expect(html).toContain(messages.firstRun.material.locked);
      expect(html).toContain(`>${messages.firstRun.openSample}</button>`);
      expect(html).toContain(`>${messages.firstRun.skip}</button>`);
      // The active step's "Criar" is the screen's one solid pill; the sample library's system does not count as step 1.
      expect(solids(html)).toEqual([messages.firstRun.system.submit]);
      expect(html).not.toContain(messages.conversations.new);
    }
  });

  it('shows on the four conversation screens', async () => {
    await withBackend(progress(0));
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    for (const html of [
      renderToStaticMarkup(await QuestionsPage({ searchParams: query() })),
      renderToStaticMarkup(await NewQuestionsConversationPage()),
      renderToStaticMarkup(await RulesPage({ searchParams: query() })),
      renderToStaticMarkup(await NewRulesConversationPage()),
    ]) {
      expect(html).toContain(`>${ptBR.firstRun.title}</h1>`);
    }
  });

  it('step 1 done: checked with the system\'s name, step 2 open with its suggested name and the system to put it in', async () => {
    await withBackend(progress(1));
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

    expect(steps(html)).toEqual(['1:done', '2:open', '3:open']);
    expect(html).toContain('Sistema «Sistema sem nome» criado.');
    expect(html).toContain(`Passo 1 · ${ptBR.firstRun.doneMark}`);
    expect(html).toContain(`value="${ptBR.firstRun.campaign.suggested}"`);
    expect(html).toContain(`<input type="hidden" name="systemId" value="${SYSTEM_ID}"/>`);
    expect(html).not.toContain(ptBR.firstRun.campaign.locked);
    expect(html).toContain(ptBR.firstRun.material.locked);
    expect(solids(html)).toEqual([ptBR.firstRun.campaign.submit]);
  });

  it('step 2 done: step 3 opens the guided upload', async () => {
    await withBackend(progress(2));
    cookieJar['__Host-gmshield-lang'] = 'en';
    const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

    expect(steps(html)).toEqual(['1:done', '2:done', '3:open']);
    expect(html).toContain('Campaign «Primeira campanha» created.');
    expect(html).toMatch(new RegExp(`<button[^>]*aria-haspopup="dialog"[^>]*>${en.firstRun.material.add}</button>`));
    expect(solids(html)).toEqual([en.firstRun.material.add]);
    expect(html).not.toContain(en.firstRun.finished.ask);
  });

  it('step 3 done: the closing card says the material is being read and must be accepted, and offers the first question', async () => {
    await withBackend(progress(3));
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      cookieJar['__Host-gmshield-lang'] = language;
      const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

      expect(steps(html)).toEqual(['1:done', '2:done', '3:done']);
      expect(html).toContain('«Livro do Jogador.pdf»');
      expect(html).toContain(messages.firstRun.finished.title);
      expect(html).toContain(messages.firstRun.finished.reading);
      expect(html).toContain(messages.firstRun.finished.accept);
      expect(solids(html)).toEqual([messages.firstRun.finished.ask]);
    }
  });

  it('step 3 done, the material to review: the closing card says so and links to its review', async () => {
    await withBackend({ ...progress(3), [MATERIALS]: page([{ ...material, state: 'needs_review' }]) });
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      cookieJar['__Host-gmshield-lang'] = language;
      const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

      expect(steps(html)).toEqual(['1:done', '2:done', '3:done']);
      expect(html).toContain(messages.firstRun.finished.review.replace('{name}', 'Livro do Jogador.pdf'));
      expect(html).toMatch(new RegExp(`<a[^>]*href="/files/${MATERIAL_ID}"[^>]*>${messages.firstRun.finished.reviewLink.replace('{name}', 'Livro do Jogador.pdf')}</a>`));
      expect(html).not.toContain(messages.firstRun.finished.reading);
      expect(solids(html)).toEqual([messages.firstRun.finished.ask]);
    }
  });

  it('step 3 done, the material ready (as after a reopen) or superseded: the card says it is ready, no review link', async () => {
    for (const state of ['ready', 'superseded']) {
      const server = await withBackend({ ...progress(3), [MATERIALS]: page([{ ...material, state }]) });
      for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
        cookieJar['__Host-gmshield-lang'] = language;
        const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

        expect(html, state).toContain(messages.firstRun.finished.ready.replace('{name}', 'Livro do Jogador.pdf'));
        expect(html).not.toContain(messages.firstRun.finished.reading);
        expect(html).not.toContain(messages.firstRun.finished.accept);
        expect(html).not.toContain('href="/files/');
        expect(solids(html)).toEqual([messages.firstRun.finished.ask]);
      }
      await server.close();
      backend = undefined;
    }
  });

  it('a failed file does not do step 3: it stays open, says the file failed, and offers the upload again', async () => {
    await withBackend({ ...progress(2), [FAILED]: page([{ ...material, id: FAILED_ID, name: 'Scan.pdf', state: 'failed' }]) });
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      cookieJar['__Host-gmshield-lang'] = language;
      const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

      expect(steps(html)).toEqual(['1:done', '2:done', '3:open']);
      expect(html).toContain(messages.firstRun.material.failed.replace('{name}', 'Scan.pdf'));
      expect(solids(html)).toEqual([messages.firstRun.material.add]);
      expect(html).not.toContain(messages.firstRun.finished.title);
    }
  });

  it('a failed file is not mentioned while step 3 is locked', async () => {
    await withBackend({ ...progress(1), [FAILED]: page([{ ...material, id: FAILED_ID, name: 'Scan.pdf', state: 'failed' }]) });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

    expect(steps(html)).toEqual(['1:done', '2:open', '3:open']);
    expect(html).toContain(ptBR.firstRun.material.locked);
    expect(html).not.toContain('Scan.pdf');
  });

  it('a counted list that cannot be read names no failed file: a good one may be there', async () => {
    await withBackend({
      ...progress(2),
      [MATERIALS]: problem(503, 'server.unavailable'),
      [FAILED]: page([{ ...material, id: FAILED_ID, name: 'Scan.pdf', state: 'failed' }]),
    });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

    expect(steps(html)).toEqual(['1:done', '2:done', '3:open']);
    expect(html).not.toContain('Scan.pdf');
  });

  it('a failed file beside one that counts: step 3 is done and the failure is not mentioned', async () => {
    await withBackend({ ...progress(3), [FAILED]: page([{ ...material, id: FAILED_ID, name: 'Scan.pdf', state: 'failed' }]) });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

    expect(steps(html)).toEqual(['1:done', '2:done', '3:done']);
    expect(html).not.toContain('Scan.pdf');
  });

  it('a list that cannot be read leaves its step not done', async () => {
    await withBackend({ [ME]: me('open'), [SYSTEMS]: problem(503, 'server.unavailable') });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));
    expect(steps(html)).toEqual(['1:open', '2:open', '3:open']);
  });

  it('sign in again: skipped or done shows the conversation screen as today', async () => {
    for (const state of ['skipped', 'done']) {
      const server = await withBackend({ [ME]: me(state) });
      cookieJar['__Host-gmshield-lang'] = 'pt-BR';
      const html = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));

      expect(html).not.toContain(ptBR.firstRun.title);
      expect(html).toContain(ptBR.conversation.noCampaign);
      expect(calls(server)).not.toContain(SYSTEMS);
      await server.close();
      backend = undefined;
    }
  });

  it('an older backend that sends no firstRun, or an account that cannot be read, shows no guidance', async () => {
    for (const reply of [me(), problem(503, 'server.unavailable')]) {
      const server = await withBackend({ [ME]: reply });
      cookieJar['__Host-gmshield-lang'] = 'pt-BR';
      const list = renderToStaticMarkup(await QuestionsPage({ searchParams: query() }));
      const fresh = renderToStaticMarkup(await NewRulesConversationPage());

      expect(list).not.toContain(ptBR.firstRun.title);
      expect(fresh).not.toContain(ptBR.firstRun.title);
      await server.close();
      backend = undefined;
    }
  });
});

describe('steps 1 and 2', () => {
  const start = (name: string) => ({ name, error: null, serial: 0 });

  it('step 1: the name kept or changed creates the system, and the page renders again with it', async () => {
    const server = await withBackend({ 'POST /api/v1/systems': { status: 201, body: system(SYSTEM_ID, 'Mesa de D&D') } });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const state = await createFirstSystemAction(start('Sistema sem nome'), form({ name: 'Mesa de D&D' }));

    expect(JSON.parse(server.calls[0]!.body)).toEqual({ name: 'Mesa de D&D' });
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(state).toEqual({ name: 'Mesa de D&D', error: null, serial: 1 });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(flashed()).toEqual({ status: 'success', message: 'Sistema «Mesa de D&D» criado.' });
  });

  it('step 1: a taken name is said under the field, with the name kept, and nothing is created', async () => {
    await withBackend({ 'POST /api/v1/systems': problem(409, 'request.system_name_taken') });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const state = await createFirstSystemAction(start('Sistema sem nome'), form({ name: 'Sistema sem nome' }));

    expect(state).toEqual({ name: 'Sistema sem nome', error: ptBR.errors.codes.request.system_name_taken, serial: 1 });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('step 2: the campaign is created in the step-1 system and becomes current', async () => {
    const created = { ...campaign(CAMPAIGN_ID, 'First campaign'), system: system(SYSTEM_ID, 'Untitled system'), version: 0 };
    const server = await withBackend({ 'POST /api/v1/campaigns': { status: 201, body: created } });
    cookieJar['__Host-gmshield-lang'] = 'en';
    const state = await createFirstCampaignAction(start('First campaign'), form({ name: 'First campaign', systemId: SYSTEM_ID }));

    expect(JSON.parse(server.calls[0]!.body)).toEqual({ name: 'First campaign', systemId: SYSTEM_ID });
    expect(state.error).toBeNull();
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(flashed()).toEqual({ status: 'success', message: 'Campaign «First campaign» created.' });
  });

  it('step 2: a taken or invalid name is said under the field; a malformed system id asks nothing of the backend', async () => {
    const server = await withBackend({ 'POST /api/v1/campaigns': problem(409, 'request.campaign_name_taken') });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';
    const taken = await createFirstCampaignAction(start('Primeira campanha'), form({ name: 'Primeira campanha', systemId: SYSTEM_ID }));
    expect(taken).toEqual({ name: 'Primeira campanha', error: ptBR.errors.codes.request.campaign_name_taken, serial: 1 });

    const malformed = await createFirstCampaignAction(taken, form({ name: 'Primeira campanha', systemId: 'x' }));
    expect(malformed.error).not.toBeNull();
    expect(malformed.serial).toBe(2);
    expect(server.calls).toHaveLength(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('finish, skip, sample and reopen', () => {
  it('finish: "Fazer a primeira pergunta" stores done and opens a new question', async () => {
    const server = await withBackend({ [PREFERENCES]: { status: 204 } });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';

    expect(await thrownDigest(() => finishFirstRunAction())).toMatch(/^NEXT_REDIRECT;[a-z]+;\/questions\/new;/);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ firstRun: 'done' });
    expect(flashed()).toEqual({ status: 'success', message: ptBR.feedback.firstRunDone });
  });

  it('skip: "Pular" stores skipped and the page renders again without the guidance', async () => {
    const server = await withBackend({ [PREFERENCES]: { status: 204 } });
    cookieJar['__Host-gmshield-lang'] = 'en';

    expect(await thrownDigest(() => skipFirstRunAction())).toBeNull();
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ firstRun: 'skipped' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(flashed()).toEqual({ status: 'success', message: en.feedback.firstRunSkipped });
  });

  it('finish, skip and reopen: a state that cannot be stored is a toast, and the page stays', async () => {
    for (const action of [finishFirstRunAction, skipFirstRunAction, reopenFirstRunAction]) {
      const server = await withBackend({ [PREFERENCES]: problem(503, 'server.unavailable') });
      cookieJar['__Host-gmshield-lang'] = 'pt-BR';
      setCookie.mockClear();
      refresh.mockClear();
      revalidatePath.mockClear();

      expect(await thrownDigest(() => action())).toBeNull();
      expect(flashed()?.status).toBe('danger');
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(revalidatePath).not.toHaveBeenCalled();
      await server.close();
      backend = undefined;
    }
  });

  it('sample: opens the sample library in the interface\'s language, stores skipped and opens a new question', async () => {
    const server = await withBackend({
      [SAMPLE]: { status: 200, body: { campaignId: SAMPLE_CAMPAIGN, systemId: SAMPLE_SYSTEM } },
      [PREFERENCES]: { status: 204 },
    });
    cookieJar['__Host-gmshield-lang'] = 'en';

    expect(await thrownDigest(() => openSampleFromFirstRunAction())).toMatch(/^NEXT_REDIRECT;[a-z]+;\/questions\/new;/);
    expect(calls(server)).toEqual([SAMPLE, PREFERENCES]);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ language: 'en' });
    expect(JSON.parse(server.calls[1]!.body)).toEqual({ firstRun: 'skipped' });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(flashed()).toEqual({ status: 'success', message: en.feedback.sampleOpened });
  });

  it('sample: opened, but skipped cannot be stored: a danger toast, and the new question opens anyway', async () => {
    const server = await withBackend({
      [SAMPLE]: { status: 200, body: { campaignId: SAMPLE_CAMPAIGN, systemId: SAMPLE_SYSTEM } },
      [PREFERENCES]: problem(503, 'server.unavailable'),
    });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';

    expect(await thrownDigest(() => openSampleFromFirstRunAction())).toMatch(/^NEXT_REDIRECT;[a-z]+;\/questions\/new;/);
    expect(calls(server)).toEqual([SAMPLE, PREFERENCES]);
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(flashed()).toEqual({ status: 'danger', message: ptBR.errors.codes.server.unavailable });
  });

  it('sample: a library not set up yet is the 10.4 toast, nothing is stored and the guidance stays', async () => {
    const server = await withBackend({ [SAMPLE]: problem(409, 'request.sample_unavailable') });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';

    expect(await thrownDigest(() => openSampleFromFirstRunAction())).toBeNull();
    expect(calls(server)).toEqual([SAMPLE]);
    expect(flashed()).toEqual({ status: 'danger', message: ptBR.errors.codes.request.sample_unavailable });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('reopen: "Mostrar o guia de início" stores open and opens Consultas', async () => {
    const server = await withBackend({ [PREFERENCES]: { status: 204 } });
    cookieJar['__Host-gmshield-lang'] = 'pt-BR';

    expect(await thrownDigest(() => reopenFirstRunAction())).toMatch(/^NEXT_REDIRECT;[a-z]+;\/questions;/);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ firstRun: 'open' });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(flashed()).toEqual({ status: 'success', message: ptBR.feedback.firstRunReopened });
  });
});

describe('the Account page\'s "Guia de início" card', () => {
  const ACCOUNT = { username: 'mestre_ana', email: 'ana@example.com', hasPassword: true, hasGoogle: false, tier: 'ordinary', language: null, theme: null };

  it('shows "Mostrar o guia de início" once the guidance is skipped or done, in both languages', async () => {
    for (const state of ['skipped', 'done']) {
      const server = await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT }, [ME]: me(state) });
      for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
        cookieJar['__Host-gmshield-lang'] = language;
        const html = renderToStaticMarkup(await AccountPage());

        expect(html).toContain(`>${messages.account.firstRun.heading}</h2>`);
        expect(html).toContain(messages.account.firstRun.lead);
        expect(html).toContain(`>${messages.account.firstRun.show}</button>`);
      }
      await server.close();
      backend = undefined;
    }
  });

  it('shows no card while the guidance is open, or when the backend sends no state', async () => {
    for (const reply of [me('open'), me()]) {
      const server = await withBackend({ 'GET /api/v1/account': { status: 200, body: ACCOUNT }, [ME]: reply });
      cookieJar['__Host-gmshield-lang'] = 'pt-BR';
      const html = renderToStaticMarkup(await AccountPage());

      expect(html).toContain(ptBR.account.preferences);
      expect(html).not.toContain(ptBR.account.firstRun.heading);
      await server.close();
      backend = undefined;
    }
  });
});
