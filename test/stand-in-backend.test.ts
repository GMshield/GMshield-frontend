import { afterEach, describe, expect, it } from 'vitest';

import {
  ANSWER_DONE,
  ARTIFACT,
  ARTIFACT_PAGE,
  ARTIFACT_VERSIONS,
  BOOK_VERSION,
  CAMPAIGN_ITEMS,
  CONVERSATION,
  CONVERSATION_ID,
  DRAFT_PROPOSAL,
  DRAFT_TEXT,
  EDITED_ARTIFACT,
  EXAMPLES,
  EXPORT_JPEG,
  SAVED_DRAFT,
  STORED_DRAFT,
  STORED_OWN_DRAFT,
  STORED_TURN,
  NOTES_VERSION,
  RECORD,
  CORRECTED_RECORD,
  COMBAT_SHIELD,
  FIRST_SHIELD,
  MOVED_NOTE,
  ROLL_PAGE,
  RENAMED_SHIELD,
  SHIELD_DELETION,
  STORED_ROLL,
  SHIELD_NOTE,
  SHIELD_NOTES,
  SHIELD_PAGE,
  RECORD_ID,
  RECORD_PAGE,
  REFERENCE_TEXT_PAGE,
  SEARCH_DONE,
  SEARCH_ID,
  SECOND_CAMPAIGN_ID,
  SHARED_ARTIFACT,
  SHARED_FROM_ARTIFACT,
  SHARED_INTO_ARTIFACT,
  SHARED_INTO_ID,
  SIGN_UP_PENDING,
  STARTING_SCOPE,
  PASSWORD_SIGN_IN_PATH,
  answer,
  exampleOf,
  loadContract,
} from '../stand-in-backend/server.mjs';

import { CONTRACT_PATH, startStandIn, type Running } from './support/servers';

const contract = loadContract(CONTRACT_PATH);

describe('stand-in backend', () => {
  let running: Running | undefined;
  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  it('reports the contract version', async () => {
    running = await startStandIn();
    const response = await fetch(`${running.url}/api/v1/version`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual({ version: contract.info.version });
  });

  it('answers every path of the contract with a valid example', () => {
    for (const [path, item] of Object.entries(contract.paths as Record<string, Record<string, unknown>>)) {
      for (const method of Object.keys(item).filter((key) => key !== 'parameters')) {
        const concrete = path.replace(/\{[^}]+\}/g, 'x');
        const result = answer(contract, method.toUpperCase(), concrete, 't');
        expect(result.status, `${method} ${path}`).toBeGreaterThanOrEqual(200);
        expect(result.status, `${method} ${path}`).toBeLessThan(300);
      }
    }
  });

  it('answers the sign-in and session paths (Story 1.9) with examples that complete a sign-in without Google', () => {
    const started = answer(contract, 'POST', '/api/v1/sign-in/google', 't');
    expect(started.status).toBe(200);
    expect(started.body).toMatchObject({ authorizationUrl: expect.stringMatching(/^\/auth\/google\/callback\?/), expiresInSeconds: 600 });
    const outcome = answer(contract, 'POST', '/api/v1/sign-in/google/callback', 't');
    expect(outcome.body).toEqual({
      outcome: 'signed_in',
      session: { sessionToken: 'example-session-token', expiresInSeconds: 604800, renewAfterSeconds: 900 },
    });
    expect(answer(contract, 'POST', '/api/v1/sign-in/complete', 't').body).toMatchObject({ sessionToken: 'example-session-token' });
    // Story 1.10: the renewal answers the same example grant, so the proxy's renewal works in test mode.
    expect(answer(contract, 'POST', '/api/v1/session/renewal', 't').body).toEqual({
      sessionToken: 'example-session-token',
      expiresInSeconds: 604800,
      renewAfterSeconds: 900,
    });
    // Story 6.4 part B: the account's id, which keys the browser's pending rolls.
    expect(answer(contract, 'GET', '/api/v1/me', 't').body).toEqual({ id: '01890a5d-ac96-774b-bcce-b302099a8057', username: 'mestre_ana', administrator: false, termsAccepted: true, firstRun: 'done', administrationNeedsGoogle: false });
    // Story 10.2: the terms accepted again.
    expect(answer(contract, 'POST', '/api/v1/account/terms', 't')).toEqual({ status: 204, type: null, body: null });
    // Story 9.1: the audit log's page.
    expect(answer(contract, 'GET', '/api/v1/administration/audit', 't').body).toMatchObject({ total: 2 });
    // Story 9.5: the accounts and the server.
    expect(answer(contract, 'GET', '/api/v1/administration/accounts', 't').body).toMatchObject({ total: 2 });
    expect(answer(contract, 'GET', '/api/v1/administration/server', 't').body).toMatchObject({ jobs: { waiting: 2 } });
    // Story 9.10: no spending ceiling is reached.
    expect(answer(contract, 'GET', '/api/v1/spending', 't').body).toEqual({ ceilingReachedUntil: null });
    // Story 9.9: the settings, as they start.
    for (const method of ['GET', 'PUT']) {
      const { settings } = answer(contract, method, '/api/v1/administration/settings', 't').body as { settings: unknown[] };
      expect(settings).toHaveLength(11);
      expect(settings).toContainEqual({ name: 'questions', value: 50, defaultValue: 50, version: 0 });
    }
    expect(answer(contract, 'DELETE', '/api/v1/session', 't')).toEqual({ status: 204, type: null, body: null });
  });

  it('answers password sign-up (Story 8.1): open, a sign-up with 202 and a pending, a resend with 202, and a confirmation', () => {
    expect(answer(contract, 'GET', '/api/v1/sign-up', 't').body).toEqual({ open: true });
    expect(answer(contract, 'POST', '/api/v1/sign-up', 't')).toEqual({ status: 202, type: 'application/json', body: { pending: SIGN_UP_PENDING } });
    expect(SIGN_UP_PENDING).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(answer(contract, 'POST', '/api/v1/sign-up/resend', 't')).toEqual({ status: 202, type: null, body: null });
    expect(answer(contract, 'POST', '/api/v1/sign-up/confirm', 't').body).toEqual({
      sessionToken: 'example-session-token',
      expiresInSeconds: 604800,
      renewAfterSeconds: 900,
    });
  });

  it('answers password recovery (Story 8.3): a request with 202, a usable link with 204, and a reset with the session', () => {
    expect(answer(contract, 'POST', '/api/v1/password-recovery', 't')).toEqual({ status: 202, type: null, body: null });
    expect(answer(contract, 'POST', '/api/v1/password-recovery/check', 't')).toEqual({ status: 204, type: null, body: null });
    expect(answer(contract, 'POST', '/api/v1/password-recovery/reset', 't')).toEqual({
      status: 200,
      type: 'application/json',
      body: { sessionToken: 'example-session-token', expiresInSeconds: 604800, renewAfterSeconds: 900 },
    });
  });

  it('answers password sign-in (Story 8.2): the example session, or by a word of the login unconfirmed, blocked or wrong', async () => {
    const signIn = (login: unknown) =>
      answer(contract, 'POST', PASSWORD_SIGN_IN_PATH, 't', '', Buffer.from(JSON.stringify({ login, password: 'aaaa bbbb cccc' })));
    const session = { sessionToken: 'example-session-token', expiresInSeconds: 604800, renewAfterSeconds: 900 };
    expect(signIn('mestre_ana')).toEqual({ status: 200, type: 'application/json', body: { outcome: 'signed_in', session } });
    expect(answer(contract, 'POST', PASSWORD_SIGN_IN_PATH, 't').body).toEqual({ outcome: 'signed_in', session });
    expect(signIn(42).body).toEqual({ outcome: 'signed_in', session });
    expect(signIn('Conta-Pendente@example.test')).toEqual({
      status: 200,
      type: 'application/json',
      body: { outcome: 'unconfirmed', pending: SIGN_UP_PENDING },
    });
    expect(signIn('conta_bloqueada')).toMatchObject({ status: 403, body: { code: 'request.account_blocked', category: 'request' } });
    expect(signIn('conta_bloqueada').body).toMatchObject({ params: {} });
    expect(signIn('conta_bloqueada_automatica')).toMatchObject({
      status: 403,
      body: { code: 'request.account_blocked', params: { until: '2026-12-04T12:00:00Z' } },
    });
    expect(signIn('senha_errada')).toMatchObject({ status: 400, body: { code: 'request.credentials_wrong', category: 'request' } });

    // Over HTTP, the body's login chooses the answer as well.
    running = await startStandIn();
    const response = await fetch(`${running.url}${PASSWORD_SIGN_IN_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'bloqueada', password: 'aaaa bbbb cccc' }),
    });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe('request.account_blocked');
  });

  it('answers a password sign-in whose login holds "muitas" with a 429 and its wait (Story 8.5)', async () => {
    const signIn = (login: unknown) =>
      answer(contract, 'POST', PASSWORD_SIGN_IN_PATH, 't', '', Buffer.from(JSON.stringify({ login, password: 'aaaa bbbb cccc' })));
    expect(signIn('Muitas_Tentativas')).toMatchObject({
      status: 429,
      headers: { 'Retry-After': '120' },
      body: { code: 'request.too_many_attempts', category: 'request', params: { retryAfterSeconds: 120 } },
    });

    running = await startStandIn();
    const response = await fetch(`${running.url}${PASSWORD_SIGN_IN_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'muitas', password: 'aaaa bbbb cccc' }),
    });
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('120');
    expect(((await response.json()) as { params: unknown }).params).toEqual({ retryAfterSeconds: 120 });
  });

  it('answers the library paths (Story 1.11) with a starter system and campaign', () => {
    const system = { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Sistema sem nome' };
    const campaign = { id: '0190a0b0-0000-7000-8000-000000000002', name: 'Primeira campanha', system };
    expect(answer(contract, 'GET', '/api/v1/campaigns/current', 't')).toMatchObject({ status: 200, body: campaign });
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign.id}`, 't')).toMatchObject({ status: 200, body: campaign });
    expect(answer(contract, 'GET', `/api/v1/systems/${system.id}`, 't')).toMatchObject({ status: 200, body: system });
  });

  it('answers the campaign paths (Story 3.2): the starter campaign listed, a new one, a change, a choice and its conversation', () => {
    const system = { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Sistema sem nome', edition: null };
    const campaign = { id: '0190a0b0-0000-7000-8000-000000000002', name: 'Primeira campanha' };
    expect(answer(contract, 'GET', '/api/v1/campaigns', 't')).toMatchObject({
      status: 200,
      body: { items: [{ ...campaign, system, archived: false }] },
    });
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign.id}`, 't')).toMatchObject({
      status: 200,
      body: { ...campaign, archived: false, version: 0 },
    });
    expect(answer(contract, 'POST', '/api/v1/campaigns', 't')).toMatchObject({
      status: 201,
      body: { name: 'Mesa de quinta', system: { id: system.id }, archived: false, version: 0 },
    });
    expect(answer(contract, 'PATCH', `/api/v1/campaigns/${campaign.id}`, 't')).toMatchObject({ status: 200, body: { ...campaign, version: 1 } });
    expect(answer(contract, 'PUT', '/api/v1/campaigns/current', 't')).toMatchObject({ status: 200, body: { ...campaign, version: 0 } });
    // Story 7.1: no party set, and a party change answers 4 players at level 5.
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign.id}`, 't').body).toMatchObject({ partySize: null, partyLevel: null });
    expect(answer(contract, 'PUT', `/api/v1/campaigns/${campaign.id}/party`, 't')).toMatchObject({
      status: 200,
      body: { ...campaign, version: 1, partySize: 4, partyLevel: 5 },
    });
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign.id}/conversation`, 't')).toMatchObject({
      status: 200,
      body: { id: '0190a0b0-0000-7000-8000-000000000020', questions: 2 },
    });
  });

  it("answers a campaign's scope (Story 3.6): the starting one with materials in every tier, and a change at version 1", () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    const read = answer(contract, 'GET', `/api/v1/campaigns/${campaign}/scope`, 't');
    expect(read).toMatchObject({ status: 200, body: { version: 0, campaignTier: true, systemTier: true, otherTier: false, modelKnowledge: false } });
    expect(read.body).toBe(STARTING_SCOPE);
    // In tier order (campaign, system, other), each on, so a test-mode shell shows every tier's materials.
    expect(STARTING_SCOPE.materials.map((material) => material.tier)).toEqual(['campaign', 'campaign', 'system', 'other']);
    expect(STARTING_SCOPE.materials.every((material) => material.on)).toBe(true);
    expect(new Set(STARTING_SCOPE.materials.map((material) => material.id)).size).toBe(STARTING_SCOPE.materials.length);
    expect(answer(contract, 'PUT', `/api/v1/campaigns/${campaign}/scope`, 't')).toMatchObject({
      status: 200,
      body: { ...STARTING_SCOPE, version: 1 },
    });
  });

  it('answers the systems paths (Story 3.1): the starter system in the list, its campaign, a new system and an edit', () => {
    const system = { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Sistema sem nome', edition: null, description: null, version: 0 };
    const campaign = { id: '0190a0b0-0000-7000-8000-000000000002', name: 'Primeira campanha' };
    expect(answer(contract, 'GET', '/api/v1/systems', 't')).toMatchObject({ status: 200, body: { items: [system] } });
    expect(answer(contract, 'GET', `/api/v1/systems/${system.id}`, 't')).toMatchObject({ status: 200, body: system });
    expect(answer(contract, 'GET', '/api/v1/campaigns/current', 't')).toMatchObject({ status: 200, body: { ...campaign, system } });
    expect(answer(contract, 'GET', '/api/v1/campaigns', 't')).toMatchObject({ status: 200, body: { items: [{ ...campaign, archived: false }] } });
    expect(answer(contract, 'POST', '/api/v1/systems', 't')).toMatchObject({
      status: 201,
      body: { name: 'D&D', edition: '5.2.1', version: 0 },
    });
    expect(answer(contract, 'PATCH', `/api/v1/systems/${system.id}`, 't')).toMatchObject({ status: 200, body: { ...system, version: 1 } });
    // Story 3.1 part B: what the starter system's deletion takes, and the delete itself (202, no body).
    expect(answer(contract, 'GET', `/api/v1/systems/${system.id}/deletion`, 't')).toMatchObject({
      status: 200,
      body: { campaigns: 1, conversations: 1, materials: 0, artifacts: 3 },
    });
    expect(answer(contract, 'DELETE', `/api/v1/systems/${system.id}`, 't')).toEqual({ status: 202, type: null, body: null });
    expect(answer(contract, 'PUT', `/api/v1/systems/${system.id}`, 't')).toMatchObject({ status: 405 });
    // Story 3.2 part B: what the starter campaign's deletion takes, and the delete itself (202, no body).
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign.id}/deletion`, 't')).toMatchObject({
      status: 200,
      body: { conversations: 1, materials: 0, artifacts: 3 },
    });
    expect(answer(contract, 'DELETE', `/api/v1/campaigns/${campaign.id}`, 't')).toEqual({ status: 202, type: null, body: null });
  });

  it('answers the upload paths (Story 1.13) with their tus headers, and a part with the offset it reaches', async () => {
    const created = answer(contract, 'POST', '/api/v1/uploads', 't');
    expect(created.status).toBe(201);
    expect(created.headers).toMatchObject({ Location: expect.stringMatching(/^\/api\/v1\/uploads\/[0-9a-f-]{36}$/), 'Tus-Resumable': '1.0.0' });
    expect(answer(contract, 'HEAD', '/api/v1/uploads/x', 't').headers).toMatchObject({ 'Upload-Offset': expect.any(String), 'Tus-Resumable': '1.0.0' });
    expect(answer(contract, 'POST', '/api/v1/uploads/x/completion', 't')).toMatchObject({ status: 201, body: { state: 'waiting' } });

    running = await startStandIn();
    const location = (await fetch(`${running.url}/api/v1/uploads`, { method: 'POST' })).headers.get('location')!;
    const part = await fetch(`${running.url}${location}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/offset+octet-stream', 'Upload-Offset': '1000' },
      body: new Uint8Array(500),
    });
    expect(part.status).toBe(204);
    expect(part.headers.get('upload-offset')).toBe('1500');
    expect(part.headers.get('tus-resumable')).toBe('1.0.0');
    const head = await fetch(`${running.url}${location}`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('upload-length')).toMatch(/^\d+$/);
  });

  it('answers the materials paths (Story 1.14) with an empty tray and a material being processed', () => {
    expect(answer(contract, 'GET', '/api/v1/materials', 't')).toMatchObject({ status: 200, body: { items: [] } });
    expect(answer(contract, 'GET', '/api/v1/materials/0190a0b0-0000-7000-8000-000000000003', 't')).toMatchObject({
      status: 200,
      body: { id: '0190a0b0-0000-7000-8000-000000000003', name: 'Livro do Jogador.pdf', state: 'processing', pages: { done: 40, total: 444, text: { done: 40, total: 364 }, image: { done: 0, total: 80 }, readDirectly: 40, readByOcr: 0, unreadable: 0, reading: 'text' }, actions: [] },
    });
  });

  it('answers a material with no superseded version, its deletion count, and both deletes with 202 (Story 3.4 part B)', () => {
    const id = '0190a0b0-0000-7000-8000-000000000003';
    expect(answer(contract, 'GET', `/api/v1/materials/${id}`, 't')).toMatchObject({ status: 200, body: { superseded: [] } });
    expect(answer(contract, 'GET', `/api/v1/materials/${id}/deletion`, 't')).toMatchObject({
      status: 200,
      body: { versions: 1, pages: 444 },
    });
    expect(answer(contract, 'DELETE', `/api/v1/materials/${id}`, 't')).toEqual({ status: 202, type: null, body: null });
    expect(answer(contract, 'DELETE', `/api/v1/materials/${id}/versions/0190a0b0-0000-7000-8000-00000000000a`, 't')).toEqual({
      status: 202,
      type: null,
      body: null,
    });
  });

  it('answers where a material belongs (Story 3.3): the starter campaign, and a change to its system at version 1', () => {
    const id = '0190a0b0-0000-7000-8000-000000000003';
    const campaign = { id: '0190a0b0-0000-7000-8000-000000000002', name: 'Primeira campanha', system: { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Sistema sem nome' } };
    expect(answer(contract, 'GET', `/api/v1/materials/${id}`, 't')).toMatchObject({
      status: 200,
      body: { version: 0, size: 134217728, belonging: { campaign, systems: [] } },
    });
    expect(answer(contract, 'PATCH', `/api/v1/materials/${id}`, 't')).toMatchObject({
      status: 200,
      body: { id, version: 1, belonging: { campaign: null, systems: [{ id: '0190a0b0-0000-7000-8000-000000000001', name: 'Sistema sem nome' }] } },
    });
    // Every other action's material carries a version and a place too, as the contract requires.
    for (const action of ['reprocess', 'retry', 'discard']) {
      const body = answer(contract, 'POST', `/api/v1/materials/${id}/${action}`, 't').body as { version?: unknown; belonging?: unknown };
      expect(typeof body.version, action).toBe('number');
      expect(body.belonging, action).toBeTruthy();
    }
  });

  it('answers a reprocess of a ready material (Story 3.4) as a new version waiting while the accepted one serves', () => {
    const id = '0190a0b0-0000-7000-8000-000000000003';
    expect(answer(contract, 'POST', `/api/v1/materials/${id}/reprocess`, 't')).toMatchObject({
      status: 200,
      body: { id, state: 'waiting', actions: [], serving: { pages: 444, size: 134217728 } },
    });
    expect(answer(contract, 'GET', `/api/v1/materials/${id}`, 't')).toMatchObject({ status: 200, body: { serving: null } });
    // Every material answer carries serving, as the contract requires.
    for (const [method, path] of [
      ['POST', 'accept'],
      ['POST', 'retry'],
      ['POST', 'discard'],
      ['PATCH', ''],
    ] as const) {
      const body = answer(contract, method, `/api/v1/materials/${id}${path === '' ? '' : `/${path}`}`, 't').body as Record<string, unknown>;
      expect('serving' in body, `${method} ${path}`).toBe(true);
    }
  });

  it('answers the report and the actions (Story 1.20): an outline with its warnings, and a material for each action', () => {
    const id = '0190a0b0-0000-7000-8000-000000000003';
    expect(answer(contract, 'GET', `/api/v1/materials/${id}/report`, 't')).toMatchObject({
      status: 200,
      body: { outline: [{ level: 1, title: 'Equipment', page: 92 }, { level: 2 }], unreadable: [{ firstPage: 40, lastPage: 41 }] },
    });
    // Story 4.2: its records by type, and the warning that some pages' records were unread.
    expect(answer(contract, 'GET', `/api/v1/materials/${id}/report`, 't')).toMatchObject({
      body: { records: [{ type: 'rule', count: 12 }, { type: 'spell', count: 30 }, { type: 'item', count: 4 }, { type: 'talento', count: 3 }] },
    });
    expect(answer(contract, 'POST', `/api/v1/materials/${id}/accept`, 't')).toMatchObject({ status: 200, body: { state: 'ready', actions: ['reprocess'] } });
    for (const action of ['reprocess', 'retry', 'discard']) {
      const answered = answer(contract, 'POST', `/api/v1/materials/${id}/${action}`, 't');
      expect(answered.status, action).toBe(200);
      expect(Array.isArray((answered.body as { actions?: unknown }).actions), action).toBe(true);
    }
    expect(answer(contract, 'GET', `/api/v1/materials/${id}/accept`, 't')).toMatchObject({ status: 405 });
  });

  it('answers a page (Story 1.19) as a picture page with lines, and its picture as a WebP', async () => {
    const id = '0190a0b0-0000-7000-8000-000000000003';
    expect(answer(contract, 'GET', `/api/v1/materials/${id}/pages/13`, 't')).toMatchObject({
      status: 200,
      type: 'application/json',
      body: { page: 13, pageTotal: 444, picture: { width: 1545, height: 2000 }, text: null, outcome: 'read_directly' },
    });
    running = await startStandIn();
    const picture = await fetch(`${running.url}/api/v1/materials/${id}/pages/13/picture?ground=review`);
    expect(picture.status).toBe(200);
    expect(picture.headers.get('content-type')).toBe('image/webp');
    const bytes = Buffer.from(await picture.arrayBuffer());
    expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
  });

  it('answers the conversation paths (Story 2.4) with sources, a recorded question and a short streamed answer', async () => {
    expect(answer(contract, 'GET', '/api/v1/conversations/current', 't')).toMatchObject({
      status: 200,
      body: { campaignId: '0190a0b0-0000-7000-8000-000000000002', hasSources: true, indexing: null, indexingFailed: null },
    });
    expect(answer(contract, 'POST', '/api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/turns', 't')).toMatchObject({
      status: 201,
      body: { language: 'pt-BR' },
    });
    running = await startStandIn();
    const stream = await fetch(`${running.url}/api/v1/turns/0190a0b0-0000-7000-8000-000000000021/events`);
    expect(stream.status).toBe(200);
    expect(stream.headers.get('content-type')).toBe('text/event-stream');
    const text = await stream.text();
    expect(text).toContain('event:delta');
    // Story 2.5: done carries the references, as TurnDoneEvent says.
    const done = /event:done\ndata:(.*)$/.exec(text.trimEnd());
    expect(done).not.toBeNull();
    expect(JSON.parse(done![1]!)).toEqual(ANSWER_DONE);
    // Every key the contract requires of TurnDoneEvent and TurnSourceReference, with its declared JSON type.
    type Schema = { required?: string[]; properties?: Record<string, { type?: string }> };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const jsonType = (value: unknown) => (Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value);
    const expectShape = (name: string, value: Record<string, unknown>) => {
      const schema = schemas[name]!;
      expect(schema.required?.length, name).toBeGreaterThan(0);
      for (const key of schema.required ?? []) {
        expect(value, `${name}.${key}`).toHaveProperty(key);
        expect(jsonType(value[key]), `${name}.${key}`).toBe(schema.properties?.[key]?.type);
      }
    };
    expectShape('TurnDoneEvent', ANSWER_DONE as unknown as Record<string, unknown>);
    // Story 2.7: a second reference, into a text page; Story 4.3 part C: a third, a cited record with its fields;
    // Story 5.1 part B: a fourth, a cited artifact.
    expect(ANSWER_DONE.references).toHaveLength(4);
    for (const reference of ANSWER_DONE.references) {
      expectShape('TurnSourceReference', reference as Record<string, unknown>);
    }
    expect(ANSWER_DONE.references.map((reference) => reference.kind)).toEqual(['passage', 'passage', 'record', 'artifact']);
    const record = ANSWER_DONE.references[2]! as Record<string, unknown>;
    const properties = schemas.TurnSourceReference!.properties as Record<string, { type?: string; enum?: string[]; pattern?: string }>;
    for (const key of ['recordId', 'recordType', 'name', 'fields']) {
      expect(jsonType(record[key]), key).toBe(properties[key]?.type);
    }
    // Story 4.4 part B (contract 1.39.0): a record type is any key of the pattern, an approved type's too.
    expect(record.recordType).toMatch(new RegExp(properties.recordType?.pattern ?? '^$'));
    for (const field of record.fields as Record<string, unknown>[]) {
      expectShape('TurnReferenceField', field);
    }
    // The answer cites the record by its id, as TurnCitationEvent allows.
    const citations = [...text.matchAll(/event:citation\ndata:(.*)\n/g)].map((match) => JSON.parse(match[1]!) as Record<string, unknown>);
    expect(citations.filter((citation) => citation.recordId === record.recordId)).toHaveLength(1);
    expect(citations.every((citation) => (typeof citation.passageId === 'string') !== (typeof citation.recordId === 'string'))).toBe(true);
    // Story 3.7: a tier event opens each version, the campaign's first, and each reference carries its tier.
    const tierEnum = properties.tier?.enum;
    expect(ANSWER_DONE.references.map((reference) => reference.tier)).toEqual(['campaign', 'system', 'system', 'campaign']);
    // Story 5.1 part B (contract 1.43.0): the artifact's reference names its artifact and version, and no place; the
    // answer cites it by its id, as a record.
    const artifact = ANSWER_DONE.references[3]! as Record<string, unknown>;
    expect(properties.kind?.enum).toContain('artifact');
    for (const key of ['artifactId', 'artifactVersion', 'recordType', 'name', 'fields', 'removed']) {
      expect(jsonType(artifact[key]), key).toBe(properties[key]?.type);
    }
    for (const key of ['materialName', 'sectionPath', 'page', 'passageIds', 'recordId']) {
      expect(artifact, key).not.toHaveProperty(key);
    }
    expect(artifact.artifactId).toBe(ARTIFACT.id);
    expect(citations.filter((citation) => citation.recordId === artifact.artifactId)).toHaveLength(1);
    for (const reference of ANSWER_DONE.references) {
      expect(tierEnum).toContain(reference.tier);
    }
    const tiers = [...text.matchAll(/event:tier\ndata:(.*)\n/g)].map((match) => JSON.parse(match[1]!) as { tier: string; offset: number });
    expect(tiers.map((tier) => tier.tier)).toEqual(['campaign', 'system']);
    expect(tiers[0]!.offset).toBe(0);
    expectShape('TurnTierEvent', tiers[1]! as unknown as Record<string, unknown>);
    const deltas = [...text.matchAll(/event:delta\ndata:(.*)\n/g)].map((match) => (JSON.parse(match[1]!) as { text: string }).text).join('');
    expect(Array.from(deltas).slice(tiers[1]!.offset).join('')).toMatch(/^No livro/);
    expect(ANSWER_DONE.silent).toBe(false);
    // Story 2.6: done says whether the GM stopped the answer, and the stop route answers 204.
    expect(ANSWER_DONE.stopped).toBe(false);
    const stopped = await fetch(`${running.url}/api/v1/turns/0190a0b0-0000-7000-8000-000000000021/stop`, { method: 'POST' });
    expect(stopped.status).toBe(204);
    expect(await stopped.text()).toBe('');
  });

  it('answers the reference pages (Story 2.7): reference 2 the picture page its passage is on, reference 1 a text page', async () => {
    const turn = '0190a0b0-0000-7000-8000-000000000021';
    const [textReference, pictureReference] = ANSWER_DONE.references;
    const picture = answer(contract, 'GET', `/api/v1/turns/${turn}/references/2/pages/13`, 't');
    expect(picture).toMatchObject({ status: 200, type: 'application/json', body: { page: 13, picture: { width: 1545, height: 2000 }, text: null } });
    const pictureBody = picture.body as { passages: { id: string; boxes: number[][] }[] };
    expect(pictureBody.passages.map((passage) => passage.id)).toEqual(pictureReference!.passageIds);
    const text = answer(contract, 'GET', `/api/v1/turns/${turn}/references/1/pages/2`, 't');
    expect(text).toMatchObject({ status: 200, body: { page: 2, picture: null, lines: [] } });
    expect(text.body).toEqual(REFERENCE_TEXT_PAGE);
    expect(REFERENCE_TEXT_PAGE.passages.map((passage) => passage.id)).toEqual(textReference!.passageIds);
    const [start, end] = REFERENCE_TEXT_PAGE.passages[0]!.range;
    expect(Array.from(REFERENCE_TEXT_PAGE.text).slice(start, end).join('')).toBe('Fire Bolt causa 1d10 de dano de fogo.');
    // Both shapes are MaterialPageView's, as the contract says.
    type Schema = { required?: string[] };
    const schema = (contract.components as { schemas: Record<string, Schema> }).schemas.MaterialPageView!;
    for (const key of schema.required ?? []) {
      expect(picture.body, key).toHaveProperty(key);
      expect(text.body, key).toHaveProperty(key);
    }
    running = await startStandIn();
    const bytes = await fetch(`${running.url}/api/v1/turns/${turn}/references/2/pages/13/picture`);
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get('content-type')).toBe('image/webp');
  });

  it('answers a search (Story 3.9): recorded with its id, done with a record, then a result in the campaign and one in the system, each page opening', async () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    expect(answer(contract, 'POST', `/api/v1/campaigns/${campaign}/searches`, 't')).toMatchObject({ status: 202, body: { id: SEARCH_ID } });
    const read = answer(contract, 'GET', `/api/v1/searches/${SEARCH_ID}`, 't');
    expect(read).toMatchObject({ status: 200, body: SEARCH_DONE });
    expect(SEARCH_DONE.results.map((result) => result.tier)).toEqual(['system', 'campaign', 'system', 'system']);
    // Story 4.3 part B: the record named as the query leads, and opens from the campaign as its system shows it.
    expect(SEARCH_DONE.results.map((result) => result.kind)).toEqual(['record', 'passage', 'passage', 'record']);
    // Story 4.4 part B: a record of a type the GM approved names its key.
    expect(SEARCH_DONE.results[3]).toMatchObject({ kind: 'record', recordType: 'talento', name: 'Conjurador de Guerra' });
    expect(SEARCH_DONE.results[0]).toMatchObject({ recordId: RECORD_ID, name: RECORD.name, recordType: RECORD.recordType.core, versionId: BOOK_VERSION, page: 2 });
    // Its passage is one of its own version's, none of the notes' passages.
    expect(SEARCH_DONE.results[0]!.passageIds).toEqual(['0190a0b0-0000-7000-8000-000000000013']);
    expect(SEARCH_DONE.results.map((result) => result.passageId)).not.toContain('0190a0b0-0000-7000-8000-000000000013');
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign}/records/${RECORD_ID}`, 't')).toMatchObject({ status: 200, body: RECORD });
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    for (const key of schemas.Search!.required ?? []) {
      expect(SEARCH_DONE, key).toHaveProperty(key);
    }
    for (const key of schemas.SearchResult!.required ?? []) {
      for (const result of SEARCH_DONE.results) {
        expect(result, key).toHaveProperty(key);
      }
    }
    // A result's page, on the ground of the current scope: the notes' text page, the book's picture page.
    const notes = answer(contract, 'GET', `/api/v1/campaigns/${campaign}/sources/${NOTES_VERSION}/pages/2`, 't');
    expect(notes.body).toEqual(REFERENCE_TEXT_PAGE);
    expect(REFERENCE_TEXT_PAGE.passages.map((passage) => passage.id)).toEqual([SEARCH_DONE.results[1]!.passageId]);
    const book = answer(contract, 'GET', `/api/v1/campaigns/${campaign}/sources/${BOOK_VERSION}/pages/13`, 't');
    expect(book).toMatchObject({ status: 200, body: { page: 13, picture: { width: 1545, height: 2000 } } });
    expect((book.body as { passages: { id: string }[] }).passages.map((passage) => passage.id)).toEqual([SEARCH_DONE.results[2]!.passageId]);
    running = await startStandIn();
    const bytes = await fetch(`${running.url}/api/v1/campaigns/${campaign}/sources/${BOOK_VERSION}/pages/13/picture`);
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get('content-type')).toBe('image/webp');
  });

  it('answers the conversations by area (Story 3.10): a list, one conversation, its stored turn, a rename and a delete', () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const listed = answer(contract, 'GET', `/api/v1/campaigns/${campaign}/conversations`, 't');
    expect(listed).toMatchObject({ status: 200, body: { total: 1, items: [{ id: CONVERSATION_ID, area: 'questions', questions: 2 }] } });
    for (const key of schemas.ConversationSummary!.required ?? []) {
      expect((listed.body as { items: unknown[] }).items[0], key).toHaveProperty(key);
    }
    expect(answer(contract, 'GET', `/api/v1/conversations/${CONVERSATION_ID}`, 't')).toMatchObject({ status: 200, body: CONVERSATION });
    expect(answer(contract, 'PATCH', `/api/v1/conversations/${CONVERSATION_ID}`, 't')).toMatchObject({
      status: 200,
      body: { id: CONVERSATION_ID, name: 'Viagem ao norte', version: 1 },
    });
    // Story 3.10 part B: what the conversation's deletion takes, and the delete itself (202, no body).
    // Story 5.6 part B: it lists one saved artifact, shared with another campaign.
    const deletion = answer(contract, 'GET', `/api/v1/conversations/${CONVERSATION_ID}/deletion`, 't');
    expect(deletion).toMatchObject({
      status: 200,
      body: { questions: 2, artifacts: [{ id: SAVED_DRAFT.id, name: SAVED_DRAFT.name, recordType: SAVED_DRAFT.recordType, overrides: false, shared: true }] },
    });
    for (const key of schemas.ConversationDeletionArtifact!.required ?? []) {
      expect((deletion.body as { artifacts: unknown[] }).artifacts[0], key).toHaveProperty(key);
    }
    expect(answer(contract, 'DELETE', `/api/v1/conversations/${CONVERSATION_ID}`, 't')).toEqual({ status: 202, type: null, body: null });
    // Story 5.4 part B: the deletion with the ticked saved artifacts, one request (202, no body).
    expect(answer(contract, 'POST', `/api/v1/conversations/${CONVERSATION_ID}/deletion`, 't')).toEqual({ status: 202, type: null, body: null });
    const turns = answer(contract, 'GET', `/api/v1/conversations/${CONVERSATION_ID}/turns`, 't');
    expect(turns).toMatchObject({ status: 200, body: { items: [STORED_TURN, STORED_DRAFT, STORED_OWN_DRAFT] } });
    for (const key of schemas.StoredTurn!.required ?? []) {
      expect(STORED_TURN, key).toHaveProperty(key);
      expect(STORED_DRAFT, key).toHaveProperty(key);
    }
    // Story 5.3 part A: the answered question and a cited draft, each with its kind, as the contract allows.
    expect(schemas.StoredTurn!.required).toContain('kind');
    expect(STORED_TURN.kind).toBe('question');
    expect(STORED_DRAFT.kind).toBe('draft');
    // Contract 1.98.0: a draft of the GM's own content has no reference, and its `own` tier event keeps it from being
    // silent (the backend's rule: a reference, a model part with model knowledge on, or an own part).
    expect(STORED_OWN_DRAFT.kind).toBe('draft');
    expect(STORED_OWN_DRAFT.events.map((event) => event.type)).toEqual(['delta', 'tier', 'done']);
    expect(STORED_OWN_DRAFT.events[1]).toMatchObject({ data: { tier: 'own', offset: 0 } });
    expect(STORED_OWN_DRAFT.events.at(-1)).toMatchObject({ data: { silent: false, references: [], proposal: { recordType: 'rule' } } });
    for (const turn of [STORED_TURN, STORED_DRAFT, STORED_OWN_DRAFT]) {
      const done = turn.events.at(-1)?.data as { silent: boolean; stopped: boolean; modelKnowledge: boolean; references: unknown[] };
      const tiers = turn.events.filter((event) => event.type === 'tier').map((event) => (event.data as { tier: string }).tier);
      const marked = tiers.includes('own') || (done.modelKnowledge && tiers.includes('model'));
      expect(done.silent, turn.id).toBe(!done.stopped && done.references.length === 0 && !marked);
    }
    expect(STORED_DRAFT.events.map((event) => event.type)).toEqual(['delta', 'citation', 'done']);
    expect(STORED_DRAFT.events[0]).toMatchObject({ type: 'delta', data: { text: expect.stringMatching(/^## /) } });
    // The stored events are the streamed answer's, by sequence, ending with its done.
    expect(STORED_TURN.events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(STORED_TURN.events.at(-1)).toEqual({ sequence: 10, type: 'done', data: ANSWER_DONE });
  });

  it('answers a proposal in conflict with a ready advice, and an approval of every proposal with its counts (contract 1.96.0)', () => {
    const page = answer(contract, 'GET', '/api/v1/systems/0190a0b0-0000-7000-8000-000000000001/proposals', 't').body as {
      items: { name: string; advice: { state: string; action: string; targetId: string; targetName: string; reason: string } | null }[];
    };
    expect(page.items.map((item) => [item.name, item.advice?.state ?? null])).toEqual([
      ['Talento', null],
      ['PV', 'ready'],
    ]);
    // "PV" is another name of the approved term the stand-in lists: a term whose name is in use cannot be merged.
    const terms = EXAMPLES['GET /api/v1/systems/{id}/terms'] as { items: { aliases: string[] }[] };
    expect(terms.items[0]!.aliases).toContain('PV');
    expect(page.items[1]!.advice).toMatchObject({ action: 'reject', name: null, targetId: null, targetName: null });
    expect(page.items[1]!.advice!.reason.length).toBeLessThanOrEqual(300);
    const approvals = ['systems', 'materials'].map((owner) =>
      answer(contract, 'POST', `/api/v1/${owner}/0190a0b0-0000-7000-8000-000000000001/proposals/approvals`, 't'),
    );
    expect(approvals.map((approved) => [approved.status, approved.body])).toEqual([
      [200, { approved: 1, conflicts: 1, remaining: 0 }],
      [200, { approved: 1, conflicts: 1, remaining: 0 }],
    ]);
  });

  it('answers a record type\'s records, a record and its version\'s pages (Story 4.3)', async () => {
    const system = '0190a0b0-0000-7000-8000-000000000001';
    const spell = '0190a0b0-0000-7000-8000-000000000601';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const listed = answer(contract, 'GET', `/api/v1/record-types/${spell}/records`, 't');
    expect(listed).toMatchObject({ status: 200, body: RECORD_PAGE });
    for (const key of schemas.RecordSummary!.required ?? []) {
      expect(RECORD_PAGE.items[0], key).toHaveProperty(key);
    }
    const read = answer(contract, 'GET', `/api/v1/systems/${system}/records/${RECORD_ID}`, 't');
    expect(read).toMatchObject({ status: 200, body: RECORD });
    for (const key of schemas.Record!.required ?? []) {
      expect(RECORD, key).toHaveProperty(key);
    }
    for (const key of schemas.RecordReference!.required ?? []) {
      expect(RECORD.references[0], key).toHaveProperty(key);
    }
    expect(RECORD.recordType.id).toBe(spell);
    const page = answer(contract, 'GET', `/api/v1/systems/${system}/records/${RECORD_ID}/pages/2`, 't');
    expect(page).toMatchObject({ status: 200, body: REFERENCE_TEXT_PAGE });
    // The first reference's page holds the record's passage it names, so the source view marks it.
    expect(RECORD.references[0]!.page).toBe(REFERENCE_TEXT_PAGE.page);
    expect(REFERENCE_TEXT_PAGE.passages.map((passage) => passage.id)).toEqual(RECORD.references[0]!.passageIds);
    for (const reference of RECORD.references) {
      expect(reference.passageIds.length).toBeGreaterThan(0);
    }
    running = await startStandIn();
    const bytes = await fetch(`${running.url}/api/v1/systems/${system}/records/${RECORD_ID}/pages/2/picture`);
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get('content-type')).toBe('image/webp');
  });

  it('answers a record\'s correction on both pages with the record as stored, its version raised (Story 4.5)', () => {
    const system = '0190a0b0-0000-7000-8000-000000000001';
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(schemas.Record!.required).toContain('version');
    expect(RECORD.version).toBe(0);
    for (const path of [`/api/v1/systems/${system}/records/${RECORD_ID}`, `/api/v1/campaigns/${campaign}/records/${RECORD_ID}`]) {
      const corrected = answer(contract, 'PATCH', path, 't');
      expect(corrected).toMatchObject({ status: 200, body: CORRECTED_RECORD });
    }
    for (const key of schemas.Record!.required ?? []) {
      expect(CORRECTED_RECORD, key).toHaveProperty(key);
    }
    expect(CORRECTED_RECORD).toMatchObject({ id: RECORD.id, version: 1, references: RECORD.references });
    expect(schemas.RecordCorrection!.required).toEqual(['fields', 'name', 'recordType', 'version']);
  });

  it('answers a record\'s delete on both pages with 204 and no body (Story 4.5 part B)', () => {
    const system = '0190a0b0-0000-7000-8000-000000000001';
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    for (const path of [`/api/v1/systems/${system}/records/${RECORD_ID}`, `/api/v1/campaigns/${campaign}/records/${RECORD_ID}`]) {
      expect(answer(contract, 'DELETE', path, 't')).toMatchObject({ status: 204, type: null, body: null });
    }
  });

  it('answers the starter campaign\'s Shields, a new one, one Shield and a rename (Story 6.1)', () => {
    const shields = '/api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/shields';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'GET', shields, 't')).toMatchObject({ status: 200, body: SHIELD_PAGE });
    expect(answer(contract, 'POST', shields, 't')).toMatchObject({ status: 201, body: COMBAT_SHIELD });
    expect(answer(contract, 'GET', `${shields}/${FIRST_SHIELD.id}`, 't')).toMatchObject({ status: 200, body: FIRST_SHIELD });
    expect(answer(contract, 'PATCH', `${shields}/${FIRST_SHIELD.id}`, 't')).toMatchObject({ status: 200, body: RENAMED_SHIELD });
    // The first one is unnamed, as every campaign's first Shield is until it is renamed.
    expect(SHIELD_PAGE.items.map((shield) => shield.name)).toEqual([null, 'Combate']);
    for (const key of schemas.ShieldPage!.required ?? []) {
      expect(SHIELD_PAGE, key).toHaveProperty(key);
    }
    for (const shield of [FIRST_SHIELD, COMBAT_SHIELD, RENAMED_SHIELD]) {
      for (const key of schemas.Shield!.required ?? []) {
        expect(shield, key).toHaveProperty(key);
      }
    }
  });

  it('answers a Shield\'s deletion preview with its notes and its deletion with 202 and no body (Stories 6.1 and 6.2 part B)', () => {
    const shield = `/api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/shields/${COMBAT_SHIELD.id}`;
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'GET', `${shield}/deletion`, 't')).toMatchObject({ status: 200, body: SHIELD_DELETION });
    expect(schemas.ShieldDeletion!.required).toEqual(['last', 'notes', 'rolls']);
    for (const key of schemas.ShieldDeletion!.required ?? []) {
      expect(SHIELD_DELETION, key).toHaveProperty(key);
    }
    expect(SHIELD_DELETION.notes).toBe(1);
    expect(SHIELD_DELETION.rolls).toBe(1);
    expect(answer(contract, 'DELETE', shield, 't')).toMatchObject({ status: 202, type: null, body: null });
  });

  it('answers a Shield\'s log with its one stored roll, a roll sent as stored now (201) and a clear with 204 (Story 6.4 part A)', () => {
    const rolls = `/api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/shields/${FIRST_SHIELD.id}/rolls`;
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'GET', rolls, 't')).toMatchObject({ status: 200, body: ROLL_PAGE });
    expect(answer(contract, 'POST', rolls, 't')).toMatchObject({ status: 201, body: STORED_ROLL });
    expect(answer(contract, 'DELETE', rolls, 't')).toMatchObject({ status: 204, type: null, body: null });
    for (const key of schemas.RollPage!.required ?? []) {
      expect(ROLL_PAGE, key).toHaveProperty(key);
    }
    for (const key of schemas.Roll!.required ?? []) {
      expect(STORED_ROLL, key).toHaveProperty(key);
    }
    expect(STORED_ROLL.total).toBe(STORED_ROLL.results.reduce((sum, face) => sum + face, 0) + 3);
  });

  it('answers a campaign\'s item encyclopedia with one system record and the stand-in artifact, alphabetical (Story 7.2)', () => {
    const items = '/api/v1/campaigns/0190a0b0-0000-7000-8000-000000000002/items';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'GET', items, 't')).toMatchObject({ status: 200, body: CAMPAIGN_ITEMS });
    for (const key of schemas.CampaignItemPage!.required ?? []) {
      expect(CAMPAIGN_ITEMS, key).toHaveProperty(key);
    }
    for (const item of CAMPAIGN_ITEMS.items) {
      for (const key of schemas.CampaignItem!.required ?? []) {
        expect(item, key).toHaveProperty(key);
      }
    }
    expect(CAMPAIGN_ITEMS.items.map((item) => item.name)).toEqual(['Adaga', ARTIFACT.name]);
    expect(CAMPAIGN_ITEMS.items[1]).toMatchObject({ kind: 'artifact', id: ARTIFACT.id, tier: null });
  });

  it('answers a note\'s move with the note held by the other Shield, its version unchanged (Story 6.2 part B)', () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'PUT', `/api/v1/campaigns/${campaign}/artifacts/${SHIELD_NOTE.id}/shield`, 't')).toMatchObject({
      status: 200,
      body: MOVED_NOTE,
    });
    expect(MOVED_NOTE).toMatchObject({ id: SHIELD_NOTE.id, shieldId: COMBAT_SHIELD.id, version: SHIELD_NOTE.version });
    expect(schemas.NoteShield!.required).toEqual(['shieldId']);
    for (const key of schemas.Artifact!.required ?? []) {
      expect(MOVED_NOTE, key).toHaveProperty(key);
    }
  });

  it('answers a Shield\'s notes, a new note and the note\'s page, and every artifact names its Shield or none (Story 6.2 part A)', () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    const notes = `/api/v1/campaigns/${campaign}/shields/${FIRST_SHIELD.id}/notes`;
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'GET', notes, 't')).toMatchObject({ status: 200, body: SHIELD_NOTES });
    expect(answer(contract, 'POST', notes, 't')).toMatchObject({ status: 201, body: SHIELD_NOTE });
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign}/artifacts/${SHIELD_NOTE.id}`, 't')).toMatchObject({ status: 200, body: SHIELD_NOTE });
    expect(SHIELD_NOTE).toMatchObject({ recordType: 'note', fields: [], version: 1, shieldId: FIRST_SHIELD.id });
    for (const key of schemas.NotePage!.required ?? []) {
      expect(SHIELD_NOTES, key).toHaveProperty(key);
    }
    for (const key of schemas.Artifact!.required ?? []) {
      expect(SHIELD_NOTE, key).toHaveProperty(key);
      expect(ARTIFACT, key).toHaveProperty(key);
    }
    expect(schemas.Artifact!.required).toContain('shieldId');
    expect(schemas.ArtifactSummary!.required).toContain('shieldId');
    for (const item of [...SHIELD_NOTES.items, ...ARTIFACT_PAGE.items]) {
      for (const key of schemas.ArtifactSummary!.required ?? []) {
        expect(item, key).toHaveProperty(key);
      }
    }
    expect(ARTIFACT.shieldId).toBeNull();
    expect(ARTIFACT_PAGE.items.every((item) => item.shieldId === null)).toBe(true);
  });

  it('answers an artifact\'s edit, its versions, one version and a restore (Story 5.2)', () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const artifact = `/api/v1/campaigns/${campaign}/artifacts/${ARTIFACT.id}`;
    expect(answer(contract, 'PATCH', artifact, 't')).toMatchObject({ status: 200, body: EDITED_ARTIFACT });
    expect(answer(contract, 'GET', `${artifact}/versions`, 't')).toMatchObject({ status: 200, body: ARTIFACT_VERSIONS });
    expect(answer(contract, 'GET', `${artifact}/versions/1`, 't')).toMatchObject({ status: 200, body: ARTIFACT });
    expect(answer(contract, 'POST', `${artifact}/versions/1/restore`, 't')).toMatchObject({ status: 200, body: EDITED_ARTIFACT });
    for (const key of schemas.Artifact!.required ?? []) {
      expect(EDITED_ARTIFACT, key).toHaveProperty(key);
    }
    for (const key of schemas.ArtifactVersionPage!.required ?? []) {
      expect(ARTIFACT_VERSIONS, key).toHaveProperty(key);
    }
    for (const item of ARTIFACT_VERSIONS.items) {
      for (const key of schemas.ArtifactVersionSummary!.required ?? []) {
        expect(item, key).toHaveProperty(key);
      }
    }
  });

  it('answers a draft\'s save with the artifact, and its decline and reopen with 204 (Story 5.4 part A)', () => {
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const turn = `/api/v1/turns/${STORED_DRAFT.id}`;
    expect(answer(contract, 'POST', `${turn}/artifact`, 't')).toMatchObject({ status: 201, body: SAVED_DRAFT });
    expect(answer(contract, 'PUT', `${turn}/save-decline`, 't')).toEqual({ status: 204, type: null, body: null });
    expect(answer(contract, 'DELETE', `${turn}/save-decline`, 't')).toEqual({ status: 204, type: null, body: null });
    for (const key of schemas.Artifact!.required ?? []) {
      expect(SAVED_DRAFT, key).toHaveProperty(key);
      expect(ARTIFACT, key).toHaveProperty(key);
    }
    // Saved from the stored draft: its proposal, its text and its conversation; one written by hand has neither.
    expect(SAVED_DRAFT).toMatchObject({ name: DRAFT_PROPOSAL.name, recordType: DRAFT_PROPOSAL.recordType, content: DRAFT_TEXT });
    expect(SAVED_DRAFT.conversationId).toBe(CONVERSATION_ID);
    expect(SAVED_DRAFT.references).toHaveLength(1);
    expect(ARTIFACT).toMatchObject({ conversationId: null, references: [] });
    // The stored draft is offered, and its done carries the proposal.
    expect(STORED_DRAFT.saving).toEqual({ state: 'offered', artifactId: null });
    expect(STORED_DRAFT.events.at(-1)).toMatchObject({ type: 'done', data: { proposal: DRAFT_PROPOSAL } });
    for (const key of schemas.TurnSaving!.required ?? []) {
      expect(STORED_DRAFT.saving, key).toHaveProperty(key);
    }
  });

  it('answers an artifact\'s delete with 202 and no body (Story 5.2 part B)', () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    expect(answer(contract, 'DELETE', `/api/v1/campaigns/${campaign}/artifacts/${ARTIFACT.id}`, 't')).toEqual({
      status: 202,
      type: null,
      body: null,
    });
  });

  it('answers a campaign\'s artifacts, one artifact and a new one (Story 5.1)', () => {
    const campaign = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign}/artifacts`, 't')).toMatchObject({ status: 200, body: ARTIFACT_PAGE });
    expect(answer(contract, 'GET', `/api/v1/campaigns/${campaign}/artifacts/${ARTIFACT.id}`, 't')).toMatchObject({ status: 200, body: ARTIFACT });
    expect(answer(contract, 'POST', `/api/v1/campaigns/${campaign}/artifacts`, 't')).toMatchObject({ status: 201, body: ARTIFACT });
    for (const key of schemas.Artifact!.required ?? []) {
      expect(ARTIFACT, key).toHaveProperty(key);
    }
    for (const key of schemas.ArtifactPage!.required ?? []) {
      expect(ARTIFACT_PAGE, key).toHaveProperty(key);
    }
    for (const item of ARTIFACT_PAGE.items) {
      for (const key of schemas.ArtifactSummary!.required ?? []) {
        expect(item, key).toHaveProperty(key);
      }
    }
    // The types in use count the rows, as the backend counts them.
    expect(ARTIFACT_PAGE.types.reduce((sum, type) => sum + type.count, 0)).toBe(ARTIFACT_PAGE.total);
  });

  it('answers a sharing with the artifact shared, and a read under another campaign as shared from the starter one (Story 5.6 part A)', () => {
    const starter = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const own = `/api/v1/campaigns/${starter}/artifacts/${ARTIFACT.id}`;
    const there = `/api/v1/campaigns/${SECOND_CAMPAIGN_ID}/artifacts/${ARTIFACT.id}`;
    expect(answer(contract, 'PUT', `${own}/sharing`, 't')).toMatchObject({ status: 200, body: SHARED_ARTIFACT });
    // Contract 1.99.0: valid in the whole system.
    expect(answer(contract, 'PUT', `${own}/scope`, 't')).toMatchObject({ status: 200, body: { id: ARTIFACT.id, scope: 'system' } });
    expect(SHARED_ARTIFACT.sharedWith).toEqual([{ campaignId: SECOND_CAMPAIGN_ID, name: 'Mesa de quinta', archived: false }]);
    // Its own campaign reads it as its own; another campaign, and a version there, as shared from the starter one.
    expect(answer(contract, 'GET', own, 't')).toMatchObject({ status: 200, body: ARTIFACT });
    expect(ARTIFACT).toMatchObject({ sharedWith: [], sharedFrom: null });
    expect(answer(contract, 'GET', there, 't')).toMatchObject({ status: 200, body: SHARED_FROM_ARTIFACT });
    expect(answer(contract, 'GET', `${there}/versions/1`, 't')).toMatchObject({ status: 200, body: SHARED_FROM_ARTIFACT });
    expect(answer(contract, 'GET', `${there}/versions`, 't')).toMatchObject({ status: 200, body: ARTIFACT_VERSIONS });
    expect(SHARED_FROM_ARTIFACT).toMatchObject({ sharedFrom: { campaignId: starter }, sharedWith: [], related: [], overrides: null, conversationId: null });
    for (const body of [ARTIFACT, SHARED_ARTIFACT, SHARED_FROM_ARTIFACT, EDITED_ARTIFACT, SAVED_DRAFT]) {
      for (const key of schemas.Artifact!.required ?? []) {
        expect(body, key).toHaveProperty(key);
      }
    }
    for (const key of schemas.ArtifactSharedWith!.required ?? []) {
      expect(SHARED_ARTIFACT.sharedWith[0], key).toHaveProperty(key);
    }
    for (const key of schemas.ArtifactSharedFrom!.required ?? []) {
      expect(SHARED_FROM_ARTIFACT.sharedFrom, key).toHaveProperty(key);
    }
  });

  it('lists an artifact shared into the starter campaign, which reads there as shared from "Mesa de quinta" (Story 5.6 part B)', () => {
    const starter = '0190a0b0-0000-7000-8000-000000000002';
    type Schema = { required?: string[] };
    const schemas = (contract.components as { schemas: Record<string, Schema> }).schemas;
    const shared = ARTIFACT_PAGE.items.filter((item) => item.sharedFrom !== null);
    expect(shared).toEqual([expect.objectContaining({ id: SHARED_INTO_ID, sharedFrom: { campaignId: SECOND_CAMPAIGN_ID, name: 'Mesa de quinta' } })]);
    // Newest first by id, the shared row among the own ones.
    expect(ARTIFACT_PAGE.items.map((item) => item.id)).toEqual([...ARTIFACT_PAGE.items.map((item) => item.id)].sort().reverse());
    expect(answer(contract, 'GET', `/api/v1/campaigns/${starter}/artifacts/${SHARED_INTO_ID}`, 't')).toMatchObject({
      status: 200,
      body: SHARED_INTO_ARTIFACT,
    });
    expect(SHARED_INTO_ARTIFACT).toMatchObject({ id: SHARED_INTO_ID, campaignId: SECOND_CAMPAIGN_ID, sharedWith: [], related: [], overrides: null });
    for (const key of schemas.Artifact!.required ?? []) {
      expect(SHARED_INTO_ARTIFACT, key).toHaveProperty(key);
    }
  });

  it('answers any other path with a 404 problem detail', async () => {
    running = await startStandIn();
    const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const response = await fetch(`${running.url}/api/v1/nothing`, { headers: { traceparent } });
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    expect(await response.json()).toEqual({
      type: 'urn:gmshield:problem:request.not_found',
      title: 'Not found',
      status: 404,
      category: 'request',
      code: 'request.not_found',
      params: {},
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    });
  });

  it('answers a method the contract does not have with 405', async () => {
    running = await startStandIn();
    const response = await fetch(`${running.url}/api/v1/version`, { method: 'DELETE' });
    expect(response.status).toBe(405);
    expect((await response.json()).code).toBe('request.method_not_allowed');
  });

  it('builds examples from schemas', () => {
    const document = {
      components: {
        schemas: {
          Item: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              count: { type: 'integer', minimum: 1 },
              tags: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
              done: { type: 'boolean' },
              note: { type: ['string', 'null'] },
              named: { type: 'string', example: 'given' },
            },
          },
        },
      },
    };
    expect(exampleOf(document, { $ref: '#/components/schemas/Item' })).toEqual({
      id: '01890a5d-ac96-774b-bcce-b302099a8057',
      count: 1,
      tags: ['a'],
      done: false,
      note: 'example',
      named: 'given',
    });
    expect(exampleOf(document, { allOf: [{ type: 'object', properties: { a: { const: 1 } } }, { type: 'object', properties: { b: { type: 'number' } } }] })).toEqual({ a: 1, b: 0 });
    expect(exampleOf(document, { oneOf: [{ type: 'string' }, { type: 'integer' }] })).toBe('example');
  });

  it('Story 5.7 part A: an export answers a small file of its format as an attachment, over HTTP too', async () => {
    const path = '/api/v1/campaigns/x/artifacts/export';
    const bytes = (result: { body: unknown }) => result.body as Buffer;
    const disposition = (result: { headers?: Record<string, string> }) => result.headers?.['Content-Disposition'];
    const pdf = answer(contract, 'GET', path, 't', '?ids=a&format=pdf');
    expect(pdf).toMatchObject({ status: 200, type: 'application/pdf' });
    expect(bytes(pdf).subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    expect(disposition(pdf)).toBe(`attachment; filename="${ARTIFACT.name}.pdf"; filename*=UTF-8''Espada%20de%20Kael.pdf`);
    expect(bytes(answer(contract, 'GET', path, 't', '?ids=a&format=txt')).toString('utf8')).toContain('Dano: 1d8 cortante');
    expect(answer(contract, 'GET', path, 't', '?ids=a&format=markdown')).toMatchObject({ type: 'text/markdown;charset=UTF-8' });
    expect(answer(contract, 'GET', path, 't', '?ids=a&format=jpg')).toMatchObject({ type: 'image/jpeg', body: EXPORT_JPEG });
    const zip = answer(contract, 'GET', path, 't', '?ids=a,b&format=jpg&language=en');
    expect(zip).toMatchObject({ status: 200, type: 'application/zip' });
    expect(disposition(zip)).toContain('filename="artifacts.zip"');
    // Two stored entries, each named in order.
    expect(bytes(zip).subarray(0, 4).readUInt32LE(0)).toBe(0x04034b50);
    expect(bytes(zip).toString('latin1')).toContain('01-Espada de Kael.jpg');
    expect(bytes(zip).toString('latin1')).toContain('02-Espada de Kael.jpg');
    expect(disposition(answer(contract, 'GET', path, 't', '?ids=a,b&format=txt'))).toContain('filename="artefatos.txt"');
    expect(answer(contract, 'GET', path, 't', '?ids=a&format=docx')).toMatchObject({ status: 400, body: { code: 'request.invalid' } });

    running = await startStandIn();
    const response = await fetch(`${running.url}${path}?ids=a&format=jpg`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('content-disposition')).toContain('Espada%20de%20Kael.jpg');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(EXPORT_JPEG);
  });

  it('Story 8.6 part A: a material has its original, and GET .../original answers a one-page PDF as an attachment', async () => {
    expect(EXAMPLES['GET /api/v1/materials/{id}']).toMatchObject({ original: { format: 'pdf', sizeBytes: 134217728 } });
    const path = '/api/v1/materials/0190a0b0-0000-7000-8000-000000000003/original';
    const pdf = answer(contract, 'GET', path, 't');
    expect(pdf).toMatchObject({ status: 200, type: 'application/pdf' });
    expect((pdf.body as Buffer).subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

    running = await startStandIn();
    const response = await fetch(`${running.url}${path}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe(`attachment; filename="Livro do Jogador.pdf"; filename*=UTF-8''Livro%20do%20Jogador.pdf`);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('Story 8.6 part B: the export is ready, asking answers it preparing, and its file is a small ZIP as an attachment', async () => {
    expect(EXAMPLES['GET /api/v1/account/export']).toMatchObject({ state: 'ready', expiresAt: '2026-12-02T12:00:00Z' });
    expect(answer(contract, 'POST', '/api/v1/account/export', 't')).toMatchObject({ status: 202, body: { state: 'preparing', sizeBytes: null } });
    const ready = answer(contract, 'GET', '/api/v1/account/export', 't');
    const path = `/api/v1/account/exports/${(ready.body as { id: string }).id}/file`;
    const zip = answer(contract, 'GET', path, 't');
    expect(zip).toMatchObject({ status: 200, type: 'application/zip' });
    expect((zip.body as Buffer).subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
    expect((zip.body as Buffer).length).toBe((ready.body as { sizeBytes: number }).sizeBytes);

    running = await startStandIn();
    const response = await fetch(`${running.url}${path}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/zip');
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="gmshield-export-2026-12-01.zip"; filename*=UTF-8''gmshield-export-2026-12-01.zip`,
    );
  });

  it('Story 8.7 part B: a deletion of the account takes chosen counts (one at zero), and the delete answers 204 with no body', async () => {
    expect(answer(contract, 'GET', '/api/v1/account/deletion', 't')).toMatchObject({
      status: 200,
      body: { systems: 1, campaigns: 2, materials: 0, artifacts: 1, conversations: 3, rolls: 5 },
    });
    expect(answer(contract, 'DELETE', '/api/v1/account', 't')).toMatchObject({ status: 204, type: null, body: null });

    running = await startStandIn();
    const response = await fetch(`${running.url}/api/v1/account`, { method: 'DELETE' });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
  });

  it('Story 9.3: the account is ordinary and under every limit', () => {
    const { body } = answer(contract, 'GET', '/api/v1/account/usage', 't') as { body: Record<string, { value: number; used: number }> };
    expect(body).toMatchObject({ unlimited: false, fileBytes: 104857600 });
    for (const limit of ['storage', 'pages', 'questions']) {
      expect(body[limit]!.used).toBeLessThan(body[limit]!.value);
    }
  });

  it('matches path templates', () => {
    const templated = { info: { version: '1.0.0' }, paths: { '/api/v1/items/{itemId}': { get: { responses: { '204': { description: 'gone' } } } } } };
    expect(answer(templated, 'GET', '/api/v1/items/abc', 't').status).toBe(204);
    expect(answer(templated, 'GET', '/api/v1/items/abc/more', 't').status).toBe(404);
  });
});
