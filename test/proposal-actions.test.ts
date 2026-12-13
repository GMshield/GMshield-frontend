import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: () => undefined,
  }),
}));
const refresh = vi.fn();
const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ refresh: () => refresh(), revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const flashed = vi.fn();
vi.mock('@/server/flash', () => ({ flash: async (...args: unknown[]) => flashed(...args) }));

const { approveAllProposalsAction, decideProposalAction } = await import('@/app/(signed-in)/proposal-actions');
const { NO_APPROVALS, NO_DECISION } = await import('@/components/ProposalList');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const CREDENTIAL = 'configured-service-credential-0123456789';
const PROPOSAL = '0190a0b0-0000-7000-8000-000000000800';
const TERM_PROPOSAL = '0190a0b0-0000-7000-8000-000000000801';
const TERM = '0190a0b0-0000-7000-8000-000000000811';
const TALENT = {
  id: PROPOSAL,
  systemId: '0190a0b0-0000-7000-8000-000000000001',
  materialId: '0190a0b0-0000-7000-8000-000000000004',
  materialName: 'Guia do Mestre.pdf',
  kind: 'record_type',
  name: 'Talento',
  definition: null,
  examples: [{ page: 40, quote: 'Talentos são habilidades especiais' }],
  state: 'pending',
  version: 0,
};

let backend: Scripted | undefined;
async function useBackend(routes: Parameters<typeof startScripted>[0]): Promise<Scripted> {
  backend = await startScripted(routes);
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  return backend;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

function problemOf(status: number, code: string) {
  return { status, body: { type: `urn:gmshield:problem:${code}`, title: 'x', status, category: code.split('.')[0], code, params: {}, traceId: 't' } };
}

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
  refresh.mockClear();
  revalidatePath.mockClear();
  flashed.mockClear();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('a decision on an ontology proposal (Story 4.4)', () => {
  it('approves, renames, merges and rejects on the version read, with a toast, and reads the pages again', async () => {
    const decided = (state: string, kind = 'record_type', name = 'Talento') => ({
      status: 200,
      body: { proposal: { ...TALENT, kind, name, state, version: 1 }, resultId: state === 'rejected' ? null : TERM },
    });
    const server = await useBackend({
      [`POST /api/v1/proposals/${PROPOSAL}/approval`]: decided('approved'),
      [`POST /api/v1/proposals/${TERM_PROPOSAL}/merge`]: decided('merged', 'term', 'PV'),
      [`POST /api/v1/proposals/${PROPOSAL}/rejection`]: decided('rejected'),
    });

    expect(await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'approve' }))).toEqual({
      error: null,
      stale: false,
      serial: 1,
    });
    await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'rename', name: '  Feat ' }));
    await decideProposalAction(NO_DECISION, form({ id: TERM_PROPOSAL, version: '0', decision: 'merge', target: TERM }));
    await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'reject' }));

    expect(server.calls.map((call) => [`${call.method} ${call.url}`, JSON.parse(call.body)])).toEqual([
      [`POST /api/v1/proposals/${PROPOSAL}/approval`, { version: 0 }],
      [`POST /api/v1/proposals/${PROPOSAL}/approval`, { version: 0, name: '  Feat ' }],
      [`POST /api/v1/proposals/${TERM_PROPOSAL}/merge`, { version: 0, targetId: TERM }],
      [`POST /api/v1/proposals/${PROPOSAL}/rejection`, { version: 0 }],
    ]);
    expect(server.calls.every((call) => call.headers['x-session-token'] === SESSION)).toBe(true);
    expect(flashed.mock.calls).toEqual([
      ['success', 'Tipo de registro «Talento» aprovado.'],
      ['success', 'Tipo de registro «Feat» aprovado.'],
      ['success', '«PV» mesclado.'],
      ['success', '«Talento» rejeitado. Ele não volta a ser proposto por este material.'],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/systems/[id]', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/files/[id]', 'page');
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it('a stale decision says so; a refusal comes back as its text; a malformed form never reaches the backend', async () => {
    const server = await useBackend({
      [`POST /api/v1/proposals/${PROPOSAL}/approval`]: problemOf(409, 'request.stale_version'),
      [`POST /api/v1/proposals/${PROPOSAL}/rejection`]: problemOf(409, 'ontology.name_taken'),
      [`POST /api/v1/proposals/${TERM_PROPOSAL}/merge`]: problemOf(400, 'ontology.merge_target_invalid'),
    });

    expect(await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'approve' }))).toEqual({
      error: null,
      stale: true,
      serial: 1,
    });
    expect((await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'reject' }))).error).toBe(
      'Este sistema já tem um tipo de registro, um termo ou um tipo básico com este nome.',
    );
    expect(
      (await decideProposalAction(NO_DECISION, form({ id: TERM_PROPOSAL, version: '0', decision: 'merge', target: TERM }))).error,
    ).toBe('Escolha um item deste sistema do mesmo tipo da proposta.');
    const malformed: readonly Record<string, string>[] = [
      { id: 'x', version: '0', decision: 'approve' },
      { id: PROPOSAL, version: '-1', decision: 'approve' },
      { id: PROPOSAL, version: '0', decision: 'admin' },
      { id: PROPOSAL, version: '0', decision: 'merge', target: 'nada' },
      { id: PROPOSAL, version: '0', decision: 'rename' },
    ];
    for (const bad of malformed) {
      expect((await decideProposalAction(NO_DECISION, form(bad))).error).toBeTruthy();
    }
    expect(server.calls).toHaveLength(3);
    expect(flashed).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('a name already in use says what to do next (2026-12-12)', () => {
  it('by the decision that was refused: approve, rename and merge each name the ways out', async () => {
    await useBackend({
      [`POST /api/v1/proposals/${PROPOSAL}/approval`]: problemOf(409, 'ontology.name_taken'),
      [`POST /api/v1/proposals/${TERM_PROPOSAL}/merge`]: problemOf(409, 'ontology.name_taken'),
    });

    const approved = await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'approve' }));
    const renamed = await decideProposalAction(NO_DECISION, form({ id: PROPOSAL, version: '0', decision: 'rename', name: 'Magia' }));
    const merged = await decideProposalAction(NO_DECISION, form({ id: TERM_PROPOSAL, version: '0', decision: 'merge', target: TERM }));

    expect(approved).toEqual({
      error:
        'O sistema já tem um tipo de registro, um termo ou um tipo básico com este nome. Use «Renomear» para aprovar com outro nome, ou «Rejeitar» se o que já existe é a mesma coisa.',
      stale: false,
      serial: 1,
    });
    expect(renamed.error).toBe('O sistema já tem um tipo de registro, um termo ou um tipo básico com este nome. Escolha outro nome.');
    expect(merged.error).toBe(
      'Não foi possível mesclar: o nome desta proposta já está em uso no sistema (por um tipo de registro, um termo ou um tipo básico), então não pode virar mais um nome de outro termo. Use «Renomear» para aprovar com outro nome, ou «Rejeitar» se o que já existe é a mesma coisa.',
    );
    expect(flashed).not.toHaveBeenCalled();
  });
});

describe('"Aprovar todas" (approve all, 2026-12-12)', () => {
  const MATERIAL = '0190a0b0-0000-7000-8000-000000000004';
  const SYSTEM = '0190a0b0-0000-7000-8000-000000000001';
  const counted = (approved: number, conflicts: number, remaining: number) => ({ status: 200, body: { approved, conflicts, remaining } });

  it('approves a system\'s or a material\'s pending proposals with no body, says the outcome in a toast and reads the pages again', async () => {
    const server = await useBackend({
      [`POST /api/v1/systems/${SYSTEM}/proposals/approvals`]: counted(12, 2, 0),
      [`POST /api/v1/materials/${MATERIAL}/proposals/approvals`]: counted(3, 0, 0),
    });

    expect(await approveAllProposalsAction(NO_APPROVALS, form({ scope: 'system', id: SYSTEM }))).toEqual({ error: null });
    expect(await approveAllProposalsAction(NO_APPROVALS, form({ scope: 'material', id: MATERIAL }))).toEqual({ error: null });

    expect(server.calls.map((call) => [`${call.method} ${call.url}`, call.body])).toEqual([
      [`POST /api/v1/systems/${SYSTEM}/proposals/approvals`, ''],
      [`POST /api/v1/materials/${MATERIAL}/proposals/approvals`, ''],
    ]);
    expect(server.calls.every((call) => call.headers['x-session-token'] === SESSION)).toBe(true);
    expect(flashed.mock.calls).toEqual([
      ['info', '12 aprovadas. 2 precisam da sua decisão: uma sugestão aparece em cada uma.'],
      ['success', '3 aprovadas.'],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/systems/[id]', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/files/[id]', 'page');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('says one, none and what the call did not reach, each in its own words', async () => {
    // Four systems, each answering another outcome.
    const systems = [1, 2, 3, 4].map((number) => `0190a0b0-0000-7000-8000-00000000090${number}`);
    await useBackend({
      [`POST /api/v1/systems/${systems[0]}/proposals/approvals`]: counted(1, 1, 0),
      [`POST /api/v1/systems/${systems[1]}/proposals/approvals`]: counted(0, 3, 0),
      [`POST /api/v1/systems/${systems[2]}/proposals/approvals`]: counted(200, 0, 30),
      [`POST /api/v1/systems/${systems[3]}/proposals/approvals`]: counted(199, 1, 1),
    });

    for (const id of systems) {
      await approveAllProposalsAction(NO_APPROVALS, form({ scope: 'system', id }));
    }

    expect(flashed.mock.calls.map((call) => call[1])).toEqual([
      '1 aprovada. 1 precisa da sua decisão: uma sugestão aparece nela.',
      'Nenhuma proposta aprovada. 3 precisam da sua decisão: uma sugestão aparece em cada uma.',
      '200 aprovadas. Outras 30 ficaram para a próxima vez: use «Aprovar todas» de novo.',
      '199 aprovadas. 1 precisa da sua decisão: uma sugestão aparece nela. Outra ficou para a próxima vez: use «Aprovar todas» de novo.',
    ]);
  });

  it('a refusal comes back as its text; a malformed form never reaches the backend', async () => {
    const server = await useBackend({ [`POST /api/v1/systems/${SYSTEM}/proposals/approvals`]: problemOf(404, 'request.not_found') });

    const refused = await approveAllProposalsAction(NO_APPROVALS, form({ scope: 'system', id: SYSTEM }));
    const bad: readonly Record<string, string>[] = [{ scope: 'campaign', id: SYSTEM }, { scope: 'system', id: 'x' }, { id: SYSTEM }];
    const malformed = await Promise.all(bad.map((fields) => approveAllProposalsAction(NO_APPROVALS, form(fields))));

    expect(typeof refused.error).toBe('string');
    expect(refused.error).not.toContain('request.not_found');
    expect(malformed.map((answer) => typeof answer.error)).toEqual(['string', 'string', 'string']);
    expect(server.calls).toHaveLength(1);
    expect(flashed).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
