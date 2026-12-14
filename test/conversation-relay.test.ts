import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StoredTurn } from '@/client/conversation';
import { relayTurnEvents, type StreamRequest } from '@/server/conversations';

import { captureOutput } from './support/capture';
import { closedAddress, startScripted, type Scripted } from './support/servers';

const CREDENTIAL = 'configured-service-credential-0123456789';
const SESSION = 'sessionTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TRACEPARENT = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
const TURN = '0190a0b0-0000-7000-8000-000000000021';
const CAMPAIGN = '0190a0b0-0000-7000-8000-000000000002';

type Live = { url: string; seen: IncomingMessage[]; closed: Promise<void>; send: (text: string) => void; close: () => Promise<void> };

/** A backend whose event stream the test writes into, and which notes when the relay goes away. */
async function streamingBackend(): Promise<Live> {
  const seen: IncomingMessage[] = [];
  const responses: ServerResponse[] = [];
  let gone: () => void = () => undefined;
  const closed = new Promise<void>((resolve) => (gone = resolve));
  const server = createServer((request, response) => {
    seen.push(request);
    responses.push(response);
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Secret': 'backend' });
    response.flushHeaders();
    request.on('close', () => gone());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    closed,
    send: (text) => responses.forEach((response) => response.write(text)),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function incoming(headers: Record<string, string> = {}, extra: Partial<StreamRequest> = {}): StreamRequest {
  return {
    headers: new Headers({ traceparent: TRACEPARENT, ...headers }),
    signal: new AbortController().signal,
    sessionToken: SESSION,
    sameOrigin: true,
    ...extra,
  };
}

describe('the turn event stream relay (Story 2.4)', () => {
  let live: Live | undefined;
  let scripted: Scripted | undefined;
  beforeEach(() => {
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', 'http://backend.invalid:8080');
    vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  });
  afterEach(async () => {
    await live?.close();
    await scripted?.close();
    live = undefined;
    scripted = undefined;
    vi.unstubAllEnvs();
  });

  it('streams the backend events as they come, forwarding Last-Event-ID and the session, nothing of the browser', async () => {
    live = await streamingBackend();
    const relayed = await relayTurnEvents(
      incoming({ 'last-event-id': '3', cookie: 'secret=1', authorization: 'Bearer browser' }),
      TURN,
      { baseUrl: live.url },
    );

    expect(relayed.status).toBe(200);
    expect(relayed.headers.get('content-type')).toBe('text/event-stream');
    expect(relayed.headers.get('cache-control')).toBe('no-store');
    expect(relayed.headers.get('x-accel-buffering')).toBe('no');
    expect(relayed.headers.get('x-secret')).toBeNull();
    const request = live.seen[0]!;
    expect(request.url).toBe(`/api/v1/turns/${TURN}/events`);
    expect(request.headers['last-event-id']).toBe('3');
    expect(request.headers['x-session-token']).toBe(SESSION);
    expect(request.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    expect(request.headers.accept).toBe('text/event-stream');
    expect(request.headers.cookie).toBeUndefined();

    // An event reaches the browser before the stream ends: nothing is buffered.
    const reader = relayed.body!.getReader();
    live.send('id:4\nevent:delta\ndata:{"text":"Fire"}\n\n');
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain('id:4\nevent:delta');
    await reader.cancel();
  });

  it('forwards only a Last-Event-ID that is a sequence', async () => {
    live = await streamingBackend();
    const relayed = await relayTurnEvents(incoming({ 'last-event-id': '3; x-evil' }), TURN, { baseUrl: live.url });
    expect(live.seen[0]!.headers['last-event-id']).toBeUndefined();
    await relayed.body?.cancel();
  });

  it('forwards a valid lastEventId query as Last-Event-ID when the header is absent, and drops an invalid one (Story 2.6)', async () => {
    live = await streamingBackend();
    const resumed = await relayTurnEvents(incoming({}, { lastEventId: '7' }), TURN, { baseUrl: live.url });
    expect(live.seen[0]!.headers['last-event-id']).toBe('7');
    await resumed.body?.cancel();

    const invalid = await relayTurnEvents(incoming({}, { lastEventId: '7\r\nx-evil: 1' }), TURN, { baseUrl: live.url });
    expect(live.seen[1]!.headers['last-event-id']).toBeUndefined();
    expect(live.seen[1]!.headers['x-evil']).toBeUndefined();
    await invalid.body?.cancel();

    // The browser's own header wins over the query.
    const both = await relayTurnEvents(incoming({ 'last-event-id': '9' }, { lastEventId: '7' }), TURN, { baseUrl: live.url });
    expect(live.seen[2]!.headers['last-event-id']).toBe('9');
    await both.body?.cancel();
  });

  it('reads the lastEventId query of the route address (Story 2.6)', async () => {
    live = await streamingBackend();
    vi.stubEnv('GMSHIELD_BACKEND_URL', live.url);
    const { NextRequest } = await import('next/server');
    const { GET } = await import('@/app/api/v1/turns/[id]/events/route');
    const controller = new AbortController();
    const request = new NextRequest(`http://gm.test/api/v1/turns/${TURN}/events?lastEventId=8`, {
      headers: { host: 'gm.test', origin: 'http://gm.test', cookie: `__Host-gmshield-session=${SESSION}.4102444800` },
      signal: controller.signal,
    });
    const relayed = await GET(request, { params: Promise.resolve({ id: TURN }) });
    expect(relayed.status).toBe(200);
    // The proxy does not run here: the route gives the stream the F13 headers itself, HSTS only over HTTPS.
    expect(relayed.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(relayed.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(relayed.headers.get('strict-transport-security')).toBeNull();
    expect(relayed.headers.get('content-type')).toContain('text/event-stream');
    expect(live.seen[0]!.url).toBe(`/api/v1/turns/${TURN}/events`);
    expect(live.seen[0]!.headers['last-event-id']).toBe('8');
    controller.abort();
    await relayed.body?.cancel().catch(() => undefined);
  });

  it('answers 421 to a host the site does not serve, before the origin or the backend (F13)', async () => {
    scripted = await startScripted({});
    vi.stubEnv('GMSHIELD_BACKEND_URL', scripted.url);
    vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', 'app.gmshield.example');
    const { NextRequest } = await import('next/server');
    const { GET } = await import('@/app/api/v1/turns/[id]/events/route');
    const output = captureOutput();
    const request = new NextRequest(`http://evil.example/api/v1/turns/${TURN}/events`, {
      headers: { host: 'evil.example', origin: 'http://evil.example', cookie: `__Host-gmshield-session=${SESSION}.4102444800` },
    });
    const refused = await GET(request, { params: Promise.resolve({ id: TURN }) });
    expect(refused.status).toBe(421);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
    expect(refused.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(await refused.json()).toMatchObject({ status: 421, code: 'request.misdirected' });
    expect(scripted.calls).toEqual([]);
    expect(output.raw()).not.toContain('evil.example');
    vi.restoreAllMocks();
  });

  it('aborts the backend request when the browser leaves', async () => {
    live = await streamingBackend();
    const leaving = new AbortController();
    const relayed = await relayTurnEvents(incoming({}, { signal: leaving.signal }), TURN, { baseUrl: live.url });
    expect(relayed.status).toBe(200);

    leaving.abort();

    await expect(live.closed).resolves.toBeUndefined();
  });

  it('refuses another origin and an id that is not one without reaching the backend', async () => {
    scripted = await startScripted({});
    const crossOrigin = await relayTurnEvents(incoming({}, { sameOrigin: false }), TURN, { baseUrl: scripted.url });
    expect(crossOrigin.status).toBe(403);
    expect(await crossOrigin.json()).toMatchObject({ code: 'request.cross_origin' });
    const malformed = await relayTurnEvents(incoming(), '../me', { baseUrl: scripted.url });
    expect(malformed.status).toBe(404);
    expect(scripted.calls).toEqual([]);
  });

  it('passes a refusal on as its problem detail, and an unreachable backend as unavailable', async () => {
    scripted = await startScripted({
      [`GET /api/v1/turns/${TURN}/events`]: { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {} } },
    });
    const refused = await relayTurnEvents(incoming(), TURN, { baseUrl: scripted.url });
    expect(refused.status).toBe(404);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
    expect(await refused.json()).toMatchObject({ code: 'request.not_found' });

    const unreachable = await relayTurnEvents(incoming(), TURN, { baseUrl: await closedAddress() });
    expect(unreachable.status).toBe(503);
    expect(await unreachable.json()).toMatchObject({ code: 'server.unavailable' });
  });
});

describe('the question relay (Story 2.4)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
  });

  async function post(headers: Record<string, string>, body: string, id = CAMPAIGN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const { POST } = await import('@/app/api/v1/campaigns/[id]/turns/route');
    const request = new NextRequest(`http://gm.test/api/v1/campaigns/${id}/turns`, {
      method: 'POST',
      headers: { host: 'gm.test', 'content-type': 'application/json', ...headers },
      body,
    });
    return POST(request, { params: Promise.resolve({ id }) });
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  it('records the question through the typed client with the session, and answers the turn', async () => {
    const turn = { id: TURN, conversationId: '0190a0b0-0000-7000-8000-000000000020', language: 'pt-BR' };
    const backend = await useBackend({ [`POST /api/v1/campaigns/${CAMPAIGN}/turns`]: { status: 201, body: turn } });

    const answered = await post(
      { origin: 'http://gm.test', cookie: `__Host-gmshield-session=${SESSION}.4102444800` },
      JSON.stringify({ question: 'Quanto dano causa Fire Bolt?' }),
    );

    expect(answered.status).toBe(201);
    expect(await answered.json()).toEqual(turn);
    expect(backend.calls).toHaveLength(1);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(JSON.parse(backend.calls[0]!.body)).toEqual({ question: 'Quanto dano causa Fire Bolt?' });
  });

  it('refuses another origin, a malformed body and no session without reaching the backend', async () => {
    const backend = await useBackend({});
    const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;
    expect((await post({ origin: 'http://evil.test', cookie }, '{"question":"x"}')).status).toBe(403);
    expect((await post({ origin: 'http://gm.test', cookie }, '{nope')).status).toBe(400);
    expect((await post({ origin: 'http://gm.test', cookie }, '{"question":7}')).status).toBe(400);
    expect((await post({ origin: 'http://gm.test' }, '{"question":"x"}')).status).toBe(401);
    expect((await post({ origin: 'http://gm.test', cookie }, '{"question":"x"}', 'nope')).status).toBe(404);
    expect(backend.calls).toEqual([]);
  });

  it('passes on the conversation a question continues, or the area of a new one, and refuses any other (Story 3.10)', async () => {
    const conversationId = '0190a0b0-0000-7000-8000-000000000020';
    const turn = { id: TURN, conversationId, language: 'pt-BR' };
    const backend = await useBackend({ [`POST /api/v1/campaigns/${CAMPAIGN}/turns`]: { status: 201, body: turn } });
    const headers = { origin: 'http://gm.test', cookie: `__Host-gmshield-session=${SESSION}.4102444800` };

    expect((await post(headers, JSON.stringify({ question: 'E agora?', conversationId }))).status).toBe(201);
    expect((await post(headers, JSON.stringify({ question: 'Nova?', area: 'rules' }))).status).toBe(201);
    expect((await post(headers, JSON.stringify({ question: 'Nula?', conversationId: null, area: null }))).status).toBe(201);
    expect(backend.calls.map((call) => JSON.parse(call.body))).toEqual([
      { question: 'E agora?', conversationId },
      { question: 'Nova?', area: 'rules' },
      { question: 'Nula?' },
    ]);
    for (const body of [{ question: 'x', conversationId: '../me' }, { question: 'x', conversationId: 7 }, { question: 'x', area: 'search' }]) {
      expect((await post(headers, JSON.stringify(body))).status).toBe(400);
    }
    expect(backend.calls).toHaveLength(3);
  });

  it('passes on the kind of a turn, a question or a draft, and refuses any other (Story 5.3 part A)', async () => {
    const conversationId = '0190a0b0-0000-7000-8000-000000000020';
    const turn = { id: TURN, conversationId, language: 'pt-BR' };
    const backend = await useBackend({ [`POST /api/v1/campaigns/${CAMPAIGN}/turns`]: { status: 201, body: turn } });
    const headers = { origin: 'http://gm.test', cookie: `__Host-gmshield-session=${SESSION}.4102444800` };
    expect((await post(headers, JSON.stringify({ question: 'Um encontro', area: 'questions', kind: 'draft' }))).status).toBe(201);
    expect((await post(headers, JSON.stringify({ question: 'Outro', conversationId, kind: 'draft' }))).status).toBe(201);
    expect((await post(headers, JSON.stringify({ question: 'Quanto?', kind: 'question' }))).status).toBe(201);
    expect((await post(headers, JSON.stringify({ question: 'Nulo?', kind: null }))).status).toBe(201);
    // Contract 1.93.0: `auto` leaves the service to tell a question from a request to create, in any area.
    expect((await post(headers, JSON.stringify({ question: 'Crie um monstro', area: 'monsters', kind: 'auto' }))).status).toBe(201);
    expect(backend.calls.map((call) => JSON.parse(call.body))).toEqual([
      { question: 'Um encontro', area: 'questions', kind: 'draft' },
      { question: 'Outro', conversationId, kind: 'draft' },
      { question: 'Quanto?', kind: 'question' },
      { question: 'Nulo?' },
      { question: 'Crie um monstro', area: 'monsters', kind: 'auto' },
    ]);
    for (const body of [{ question: 'x', kind: 'proposal' }, { question: 'x', kind: 7 }, { question: 'x', kind: 'DRAFT' }]) {
      expect((await post(headers, JSON.stringify(body))).status).toBe(400);
    }
    expect(backend.calls).toHaveLength(5);
  });

  it('passes on the backend refusal of a draft outside the questions area with its field (Story 5.3 part A)', async () => {
    const problem = { status: 400, category: 'request', code: 'request.invalid', params: { field: 'kind' } };
    await useBackend({ [`POST /api/v1/campaigns/${CAMPAIGN}/turns`]: { status: 400, body: problem } });
    const refused = await post(
      { origin: 'http://gm.test', cookie: `__Host-gmshield-session=${SESSION}.4102444800` },
      JSON.stringify({ question: 'Um item', area: 'rules', kind: 'draft' }),
    );
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: 'request.invalid', params: { field: 'kind' } });
  });

  it('passes the backend refusal on with its status', async () => {
    await useBackend({
      [`POST /api/v1/campaigns/${CAMPAIGN}/turns`]: { status: 400, body: { status: 400, category: 'request', code: 'request.invalid', params: {} } },
    });
    const refused = await post({ origin: 'http://gm.test', cookie: `__Host-gmshield-session=${SESSION}.4102444800` }, '{"question":" "}');
    expect(refused.status).toBe(400);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
    expect(await refused.json()).toMatchObject({ code: 'request.invalid' });
  });
});

describe("the browser's question call (Story 2.4)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts to the relay on this site and answers the turn or the problem', async () => {
    const { postQuestion, turnEventsUrl } = await import('@/client/conversation');
    const turn = { id: TURN, conversationId: 'c', language: null };
    const send = vi.fn(async () => new Response(JSON.stringify(turn), { status: 201 }));
    vi.stubGlobal('fetch', send);

    expect(await postQuestion(CAMPAIGN, 'Quanto?')).toEqual({ ok: true, turn });
    expect(send).toHaveBeenCalledWith(`/api/v1/campaigns/${CAMPAIGN}/turns`, expect.objectContaining({ method: 'POST', body: '{"question":"Quanto?"}' }));

    const problem = { status: 404, category: 'request', code: 'request.not_found', params: {} };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(problem), { status: 404 })));
    expect(await postQuestion(CAMPAIGN, 'Quanto?')).toEqual({ ok: false, problem });

    // Story 3.10: a conversation to continue, else the area of a new one.
    vi.stubGlobal('fetch', send);
    await postQuestion(CAMPAIGN, 'E agora?', { conversationId: 'c', area: 'rules' });
    expect(send).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ body: '{"question":"E agora?","conversationId":"c"}' }));
    await postQuestion(CAMPAIGN, 'Nova?', { conversationId: null, area: 'rules' });
    expect(send).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ body: '{"question":"Nova?","area":"rules"}' }));
    // Story 5.3 part A: a draft names its kind.
    await postQuestion(CAMPAIGN, 'Um encontro', { area: 'questions', kind: 'draft' });
    expect(send).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ body: '{"question":"Um encontro","area":"questions","kind":"draft"}' }),
    );
    await postQuestion(CAMPAIGN, 'Outro', { conversationId: 'c', kind: 'draft' });
    expect(send).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ body: '{"question":"Outro","conversationId":"c","kind":"draft"}' }));

    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 502 })));
    expect(await postQuestion(CAMPAIGN, 'Quanto?')).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await postQuestion(CAMPAIGN, 'Quanto?')).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });

    expect(turnEventsUrl(TURN)).toBe(`/api/v1/turns/${TURN}/events`);
  });
});

describe('the stop relay (Story 2.6)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
  });

  async function stop(headers: Record<string, string>, id = TURN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const { POST } = await import('@/app/api/v1/turns/[id]/stop/route');
    const request = new NextRequest(`http://gm.test/api/v1/turns/${id}/stop`, { method: 'POST', headers: { host: 'gm.test', ...headers } });
    return POST(request, { params: Promise.resolve({ id }) });
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;

  it('stops the turn through the typed client with the session, and answers 204', async () => {
    const backend = await useBackend({ [`POST /api/v1/turns/${TURN}/stop`]: { status: 204 } });

    const stopped = await stop({ origin: 'http://gm.test', cookie });

    expect(stopped.status).toBe(204);
    expect(stopped.headers.get('cache-control')).toBe('no-store');
    expect(await stopped.text()).toBe('');
    expect(backend.calls).toHaveLength(1);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(backend.calls[0]!.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
  });

  it('refuses another origin, an id that is not one and no session without reaching the backend', async () => {
    const backend = await useBackend({});
    expect((await stop({ origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await stop({ origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
    expect((await stop({ origin: 'http://gm.test' })).status).toBe(401);
    expect(backend.calls).toEqual([]);
  });

  it("passes another owner's turn on as not found", async () => {
    await useBackend({
      [`POST /api/v1/turns/${TURN}/stop`]: { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {} } },
    });
    const refused = await stop({ origin: 'http://gm.test', cookie });
    expect(refused.status).toBe(404);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
    expect(await refused.json()).toMatchObject({ code: 'request.not_found' });
  });
});

describe('the dismissal relay (Story 3.11)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function dismissal(method: 'PUT' | 'DELETE', headers: Record<string, string>, id = TURN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/turns/[id]/dismissal/route');
    const request = new NextRequest(`http://gm.test/api/v1/turns/${id}/dismissal`, { method, headers: { host: 'gm.test', ...headers } });
    return route[method](request, { params: Promise.resolve({ id }) });
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;

  it('dismisses (PUT) and undoes (DELETE) through the typed client with the session, each answering 204', async () => {
    const backend = await useBackend({
      [`PUT /api/v1/turns/${TURN}/dismissal`]: { status: 204 },
      [`DELETE /api/v1/turns/${TURN}/dismissal`]: { status: 204 },
    });

    for (const method of ['PUT', 'DELETE'] as const) {
      const answered = await dismissal(method, { origin: 'http://gm.test', cookie });
      expect(answered.status).toBe(204);
      expect(answered.headers.get('cache-control')).toBe('no-store');
      expect(await answered.text()).toBe('');
    }
    expect(backend.calls.map((call) => call.method)).toEqual(['PUT', 'DELETE']);
    for (const call of backend.calls) {
      expect(call.headers['x-session-token']).toBe(SESSION);
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    }
  });

  it('refuses another origin, an id that is not one and no session without reaching the backend', async () => {
    const backend = await useBackend({});
    for (const method of ['PUT', 'DELETE'] as const) {
      expect((await dismissal(method, { origin: 'http://evil.test', cookie })).status).toBe(403);
      expect((await dismissal(method, { origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
      expect((await dismissal(method, { origin: 'http://gm.test' })).status).toBe(401);
    }
    expect(backend.calls).toEqual([]);
  });

  it("passes an answer still being written and another owner's turn on as the backend's problems", async () => {
    await useBackend({
      [`PUT /api/v1/turns/${TURN}/dismissal`]: {
        status: 409,
        body: { status: 409, category: 'conversation', code: 'conversation.turn_running', params: {} },
      },
      [`DELETE /api/v1/turns/${TURN}/dismissal`]: { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {} } },
    });
    const running = await dismissal('PUT', { origin: 'http://gm.test', cookie });
    expect(running.status).toBe(409);
    expect(running.headers.get('content-type')).toBe('application/problem+json');
    expect(await running.json()).toMatchObject({ code: 'conversation.turn_running' });
    const missing = await dismissal('DELETE', { origin: 'http://gm.test', cookie });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'request.not_found' });
  });

  it("the browser's call goes to the relay on this site: done on 204, else the problem or the generic one", async () => {
    const { setDismissal } = await import('@/client/conversation');
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', send);
    expect(await setDismissal(TURN, 'dismiss')).toEqual({ ok: true });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/dismissal`, expect.objectContaining({ method: 'PUT' }));
    expect(await setDismissal(TURN, 'restore')).toEqual({ ok: true });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/dismissal`, expect.objectContaining({ method: 'DELETE' }));

    const problem = { status: 409, category: 'conversation', code: 'conversation.turn_running', params: {} };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(problem), { status: 409 })));
    expect(await setDismissal(TURN, 'dismiss')).toEqual({ ok: false, problem });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 502 })));
    expect(await setDismissal(TURN, 'dismiss')).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await setDismissal(TURN, 'restore')).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });
  });
});

describe('the bookmark and saved answers relays (Story 3.12)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function bookmark(method: 'PUT' | 'DELETE', headers: Record<string, string>, id = TURN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/turns/[id]/bookmark/route');
    const request = new NextRequest(`http://gm.test/api/v1/turns/${id}/bookmark`, { method, headers: { host: 'gm.test', ...headers } });
    return route[method](request, { params: Promise.resolve({ id }) });
  }

  async function saved(query: string, headers: Record<string, string>): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/saved-answers/route');
    return route.GET(
      new NextRequest(`http://gm.test/api/v1/saved-answers${query}`, { headers: { host: 'gm.test', 'sec-fetch-site': 'same-origin', ...headers } }),
    );
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;
  const PAGE = {
    items: [
      {
        turnId: TURN,
        conversationId: '0190a0b0-0000-7000-8000-000000000020',
        campaignId: CAMPAIGN,
        campaignName: 'Primeira campanha',
        area: 'questions',
        conversationName: 'Quanto dano causa Fire Bolt?',
        savedAt: '2026-11-22T12:05:00Z',
        excerpt: 'Fire Bolt causa 1d10.',
      },
    ],
    nextCursor: '10',
    total: 11,
  };

  it('saves (PUT) and removes (DELETE) through the typed client with the session, each answering 204', async () => {
    const backend = await useBackend({
      [`PUT /api/v1/turns/${TURN}/bookmark`]: { status: 204 },
      [`DELETE /api/v1/turns/${TURN}/bookmark`]: { status: 204 },
    });
    for (const method of ['PUT', 'DELETE'] as const) {
      const answered = await bookmark(method, { origin: 'http://gm.test', cookie });
      expect(answered.status).toBe(204);
      expect(answered.headers.get('cache-control')).toBe('no-store');
      expect(await answered.text()).toBe('');
    }
    expect(backend.calls.map((call) => call.method)).toEqual(['PUT', 'DELETE']);
    for (const call of backend.calls) {
      expect(call.headers['x-session-token']).toBe(SESSION);
      expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    }
  });

  it('refuses another origin, an id that is not one and no session without reaching the backend', async () => {
    const backend = await useBackend({});
    for (const method of ['PUT', 'DELETE'] as const) {
      expect((await bookmark(method, { origin: 'http://evil.test', cookie })).status).toBe(403);
      expect((await bookmark(method, { origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
      expect((await bookmark(method, { origin: 'http://gm.test' })).status).toBe(401);
    }
    expect(backend.calls).toEqual([]);
  });

  it("passes an answer that is not done and another owner's turn on as the backend's problems", async () => {
    await useBackend({
      [`PUT /api/v1/turns/${TURN}/bookmark`]: {
        status: 409,
        body: { status: 409, category: 'conversation', code: 'conversation.turn_not_done', params: {} },
      },
      [`DELETE /api/v1/turns/${TURN}/bookmark`]: { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {} } },
    });
    const notDone = await bookmark('PUT', { origin: 'http://gm.test', cookie });
    expect(notDone.status).toBe(409);
    expect(notDone.headers.get('content-type')).toBe('application/problem+json');
    expect(await notDone.json()).toMatchObject({ code: 'conversation.turn_not_done' });
    const missing = await bookmark('DELETE', { origin: 'http://gm.test', cookie });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'request.not_found' });
  });

  it('reads a page of the saved answers with its limit and offset, and refuses a malformed one without the backend', async () => {
    const backend = await useBackend({
      'GET /api/v1/saved-answers?limit=10&offset=10': { status: 200, body: PAGE },
      'GET /api/v1/saved-answers': { status: 200, body: { items: [], total: 0 } },
    });
    const read = await saved('?limit=10&offset=10', { cookie });
    expect(read.status).toBe(200);
    expect(read.headers.get('cache-control')).toBe('no-store');
    expect(await read.json()).toEqual(PAGE);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect((await saved('', { cookie })).status).toBe(200);
    const count = backend.calls.length;
    for (const query of ['?limit=0', '?limit=51', '?limit=01', '?limit=x', '?offset=-1', '?offset=100001', '?offset=1.5']) {
      const refused = await saved(query, { cookie });
      expect(refused.status, query).toBe(400);
      expect(await refused.json()).toMatchObject({ code: 'request.invalid' });
    }
    expect((await saved('', { origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await saved('', { origin: 'http://gm.test' })).status).toBe(401);
    expect(backend.calls).toHaveLength(count);
  });

  it("the browser's calls go to the relays on this site: done on 204 or a page, else the problem or the generic one", async () => {
    const { loadSavedAnswers, setBookmark } = await import('@/client/conversation');
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', send);
    expect(await setBookmark(TURN, 'save')).toEqual({ ok: true });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/bookmark`, expect.objectContaining({ method: 'PUT' }));
    expect(await setBookmark(TURN, 'remove')).toEqual({ ok: true });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/bookmark`, expect.objectContaining({ method: 'DELETE' }));
    const problem = { status: 409, category: 'conversation', code: 'conversation.turn_not_done', params: {} };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(problem), { status: 409 })));
    expect(await setBookmark(TURN, 'save')).toEqual({ ok: false, problem });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await setBookmark(TURN, 'remove')).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });

    const list = vi.fn(async () => new Response(JSON.stringify(PAGE), { status: 200 }));
    vi.stubGlobal('fetch', list);
    expect(await loadSavedAnswers(10, 10)).toEqual({ ok: true, items: PAGE.items, total: 11 });
    expect(list).toHaveBeenLastCalledWith('/api/v1/saved-answers?limit=10&offset=10', expect.objectContaining({ cache: 'no-store' }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 502 })));
    expect(await loadSavedAnswers(0, 10)).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });
  });
});

describe('the draft save relays (Story 5.4 part A)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function save(body: string, headers: Record<string, string>, id = TURN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/turns/[id]/artifact/route');
    const request = new NextRequest(`http://gm.test/api/v1/turns/${id}/artifact`, {
      method: 'POST',
      body,
      headers: { host: 'gm.test', 'content-type': 'application/json', ...headers },
    });
    return route.POST(request, { params: Promise.resolve({ id }) });
  }

  async function decline(method: 'PUT' | 'DELETE', headers: Record<string, string>, id = TURN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/turns/[id]/save-decline/route');
    const request = new NextRequest(`http://gm.test/api/v1/turns/${id}/save-decline`, { method, headers: { host: 'gm.test', ...headers } });
    return route[method](request, { params: Promise.resolve({ id }) });
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;
  const ARTIFACT = {
    id: '0190a0b0-0000-7000-8000-000000000903',
    campaignId: CAMPAIGN,
    recordType: 'encounter',
    name: 'Emboscada na Cripta',
    fields: [],
    content: '## Cripta',
    version: 1,
    currentVersion: 1,
    createdAt: '2026-11-26T12:05:00Z',
    conversationId: '0190a0b0-0000-7000-8000-000000000020',
    references: [],
  };

  it('saves through the typed client with the session and the body as sent, answering 201 with the artifact', async () => {
    const backend = await useBackend({ [`POST /api/v1/turns/${TURN}/artifact`]: { status: 201, body: ARTIFACT } });
    const saved = await save(JSON.stringify({ name: 'Cripta', recordType: 'encounter', content: 'Editado.' }), { origin: 'http://gm.test', cookie });
    expect(saved.status).toBe(201);
    expect(saved.headers.get('cache-control')).toBe('no-store');
    expect(await saved.json()).toEqual(ARTIFACT);
    expect(backend.calls).toHaveLength(1);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(backend.calls[0]!.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    expect(JSON.parse(backend.calls[0]!.body)).toEqual({ name: 'Cripta', recordType: 'encounter', content: 'Editado.' });
    // Without content, none is sent: the backend takes the draft's text.
    await save(JSON.stringify({ name: 'Cripta', recordType: 'encounter' }), { origin: 'http://gm.test', cookie });
    expect(JSON.parse(backend.calls[1]!.body)).toEqual({ name: 'Cripta', recordType: 'encounter' });
  });

  it('passes a rule check and a record to override on (Story 7.5 part B)', async () => {
    const backend = await useBackend({ [`POST /api/v1/turns/${TURN}/artifact`]: { status: 201, body: ARTIFACT } });
    const sent = { name: 'Regra', recordType: 'rule', ruleCheckId: '0190a0b0-0000-7000-8000-000000000a01', overrides: '0190a0b0-0000-7000-8000-000000000700' };
    expect((await save(JSON.stringify(sent), { origin: 'http://gm.test', cookie })).status).toBe(201);
    expect(JSON.parse(backend.calls[0]!.body)).toEqual(sent);
    for (const broken of ['{"name":"R","recordType":"rule","ruleCheckId":5}', '{"name":"R","recordType":"rule","overrides":[]}']) {
      expect((await save(broken, { origin: 'http://gm.test', cookie })).status, broken).toBe(400);
    }
    expect(backend.calls).toHaveLength(1);
  });

  it('passes a balance check on (Story 7.6 part B)', async () => {
    const backend = await useBackend({ [`POST /api/v1/turns/${TURN}/artifact`]: { status: 201, body: ARTIFACT } });
    const sent = { name: 'Espada', recordType: 'item', balanceCheckId: '0190a0b0-0000-7000-8000-000000000a02' };
    expect((await save(JSON.stringify(sent), { origin: 'http://gm.test', cookie })).status).toBe(201);
    expect(JSON.parse(backend.calls[0]!.body)).toEqual(sent);
    expect((await save('{"name":"E","recordType":"item","balanceCheckId":{}}', { origin: 'http://gm.test', cookie })).status).toBe(400);
    expect(backend.calls).toHaveLength(1);
  });

  it('refuses another origin, an id that is not one, no session and a malformed body without reaching the backend', async () => {
    const backend = await useBackend({});
    const body = JSON.stringify({ name: 'Cripta', recordType: 'encounter' });
    expect((await save(body, { origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await save(body, { origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
    expect((await save(body, { origin: 'http://gm.test' })).status).toBe(401);
    for (const broken of ['nope', '[]', 'null', '{"name":"Cripta"}', '{"name":5,"recordType":"encounter"}', '{"name":"Cripta","recordType":"encounter","content":7}']) {
      const refused = await save(broken, { origin: 'http://gm.test', cookie });
      expect(refused.status, broken).toBe(400);
      expect(await refused.json()).toMatchObject({ code: 'request.invalid' });
    }
    for (const method of ['PUT', 'DELETE'] as const) {
      expect((await decline(method, { origin: 'http://evil.test', cookie })).status).toBe(403);
      expect((await decline(method, { origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
      expect((await decline(method, { origin: 'http://gm.test' })).status).toBe(401);
    }
    expect(backend.calls).toEqual([]);
  });

  it("passes the backend's refusals on as they are: a field, a draft not offered, one saved already", async () => {
    await useBackend({
      [`POST /api/v1/turns/${TURN}/artifact`]: {
        status: 400,
        body: { status: 400, category: 'request', code: 'request.invalid', params: { field: 'recordType' } },
      },
      [`PUT /api/v1/turns/${TURN}/save-decline`]: {
        status: 409,
        body: { status: 409, category: 'conversation', code: 'conversation.turn_saved', params: {} },
      },
      [`DELETE /api/v1/turns/${TURN}/save-decline`]: {
        status: 409,
        body: { status: 409, category: 'conversation', code: 'conversation.turn_not_saveable', params: {} },
      },
    });
    const refused = await save(JSON.stringify({ name: 'Cripta', recordType: '' }), { origin: 'http://gm.test', cookie });
    expect(refused.status).toBe(400);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
    expect(await refused.json()).toMatchObject({ params: { field: 'recordType' } });
    expect(await (await decline('PUT', { origin: 'http://gm.test', cookie })).json()).toMatchObject({ code: 'conversation.turn_saved' });
    const notOffered = await decline('DELETE', { origin: 'http://gm.test', cookie });
    expect(notOffered.status).toBe(409);
    expect(await notOffered.json()).toMatchObject({ code: 'conversation.turn_not_saveable' });
  });

  it('declines (PUT) and offers again (DELETE) through the typed client with the session, each answering 204', async () => {
    const backend = await useBackend({
      [`PUT /api/v1/turns/${TURN}/save-decline`]: { status: 204 },
      [`DELETE /api/v1/turns/${TURN}/save-decline`]: { status: 204 },
    });
    for (const method of ['PUT', 'DELETE'] as const) {
      const answered = await decline(method, { origin: 'http://gm.test', cookie });
      expect(answered.status).toBe(204);
      expect(await answered.text()).toBe('');
    }
    expect(backend.calls.map((call) => call.method)).toEqual(['PUT', 'DELETE']);
    expect(backend.calls.every((call) => call.headers['x-session-token'] === SESSION)).toBe(true);
  });

  it("the browser's calls go to the relays on this site: the artifact or done, else the problem or the generic one", async () => {
    const { saveDraft, setSaveDecline, savingOf, parseDone } = await import('@/client/conversation');
    const send = vi.fn(async () => new Response(JSON.stringify(ARTIFACT), { status: 201 }));
    vi.stubGlobal('fetch', send);
    expect(await saveDraft(TURN, { name: 'Cripta', recordType: 'encounter' })).toEqual({ ok: true, artifactId: ARTIFACT.id, name: ARTIFACT.name });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/artifact`, expect.objectContaining({ method: 'POST', body: '{"name":"Cripta","recordType":"encounter"}' }));
    const problem = { status: 400, category: 'request', code: 'request.invalid', params: { field: 'content', max: 20000 } };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(problem), { status: 400 })));
    expect(await saveDraft(TURN, { name: 'Cripta', recordType: 'encounter', content: 'x' })).toEqual({ ok: false, problem });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await saveDraft(TURN, { name: 'Cripta', recordType: 'encounter' })).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });

    const toggle = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', toggle);
    expect(await setSaveDecline(TURN, 'decline')).toEqual({ ok: true });
    expect(toggle).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/save-decline`, expect.objectContaining({ method: 'PUT' }));
    expect(await setSaveDecline(TURN, 'reopen')).toEqual({ ok: true });
    expect(toggle).toHaveBeenLastCalledWith(`/api/v1/turns/${TURN}/save-decline`, expect.objectContaining({ method: 'DELETE' }));

    // A stored turn's save state, and a done's proposal: only what they carry, well formed.
    const turn: StoredTurn = { id: TURN, question: 'q', language: 'pt-BR', createdAt: '2026-11-26T12:00:00Z', events: [], bookmarked: false, kind: 'draft', partySet: true };
    expect(savingOf({ ...turn, saving: { state: 'offered', artifactId: null } })).toEqual({ state: 'offered', artifactId: null });
    expect(savingOf({ ...turn, saving: { state: 'saved', artifactId: ARTIFACT.id } })).toEqual({ state: 'saved', artifactId: ARTIFACT.id });
    expect(savingOf({ ...turn, saving: { state: 'saved', artifactId: null } })).toBeNull();
    expect(savingOf(turn)).toBeNull();
    const reference = { number: 1, kind: 'passage', materialName: 'Livro', sectionPath: [], page: 2, passageIds: ['p'], removed: false };
    expect(parseDone({ references: [reference], proposal: { name: 'Cripta', recordType: null } }).proposal).toEqual({ name: 'Cripta', recordType: null });
    expect(parseDone({ references: [reference], proposal: { name: '  ', recordType: 'encounter' } }).proposal).toBeNull();
    expect(parseDone({ silent: true, references: [], proposal: { name: 'Cripta', recordType: null } }).proposal).toBeNull();
  });
});

describe("the browser's stop call and stream address (Story 2.6)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the stop to the relay on this site, true only for 204', async () => {
    const { stopTurn } = await import('@/client/conversation');
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', send);
    expect(await stopTurn(TURN)).toBe(true);
    expect(send).toHaveBeenCalledWith(`/api/v1/turns/${TURN}/stop`, expect.objectContaining({ method: 'POST' }));

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    expect(await stopTurn(TURN)).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await stopTurn(TURN)).toBe(false);
  });

  it('names the last event id of a reopened stream in its address', async () => {
    const { turnEventsUrl } = await import('@/client/conversation');
    expect(turnEventsUrl(TURN, '7')).toBe(`/api/v1/turns/${TURN}/events?lastEventId=7`);
    expect(turnEventsUrl(TURN, null)).toBe(`/api/v1/turns/${TURN}/events`);
  });

  it('reads a stopped done: never silent, its references kept', async () => {
    const { parseDone } = await import('@/client/conversation');
    const reference = { number: 1, kind: 'passage', materialName: 'Livro', sectionPath: [], page: 2, passageIds: ['p'], removed: false };
    expect(parseDone({ stopped: true, silent: false, references: [] })).toEqual({ stopped: true, silent: false, modelKnowledge: false, references: [], proposal: null, kind: null });
    expect(parseDone({ stopped: true, silent: true, references: [reference] })).toEqual({ stopped: true, silent: false, modelKnowledge: false, references: [reference], proposal: null, kind: null });
    expect(parseDone({ stopped: false, silent: false, references: [] })).toEqual({ stopped: false, silent: true, modelKnowledge: false, references: [], proposal: null, kind: null });
    expect(parseDone({ silent: false, references: [reference] })).toEqual({ stopped: false, silent: false, modelKnowledge: false, references: [reference], proposal: null, kind: null });
    // Contract 1.93.0: the kind the worker decided for a turn asked as `auto`; any other word is none.
    expect(parseDone({ stopped: false, silent: false, references: [], kind: 'draft' }).kind).toBe('draft');
    expect(parseDone({ stopped: false, silent: false, references: [], kind: 'question' }).kind).toBe('question');
    expect(parseDone({ stopped: false, silent: false, references: [], kind: 'auto' }).kind).toBeNull();
  });

  it('Story 4.3 part C: reads a record citation and a record reference, and a reference without a kind as a place', async () => {
    const { parseCitation, parseDone, isRecordReference } = await import('@/client/conversation');
    expect(parseCitation({ recordId: 'r', offset: 4 })).toEqual({ recordId: 'r', offset: 4 });
    expect(parseCitation({ passageId: 'p', offset: 4 })).toEqual({ passageId: 'p', offset: 4 });
    expect(parseCitation({ passageId: 'p', recordId: 'r', offset: 4 })).toBeNull();
    expect(parseCitation({ offset: 4 })).toBeNull();
    expect(parseCitation({ recordId: 'r', offset: -1 })).toBeNull();
    const place = { number: 1, materialName: 'Livro', sectionPath: [], page: 2, passageIds: ['p'], removed: false };
    const record = {
      ...place,
      number: 2,
      kind: 'record',
      recordId: 'r',
      recordType: 'spell',
      name: 'Luz',
      fields: [{ name: 'Nível', value: '0' }],
    };
    const done = parseDone({ stopped: false, silent: false, references: [place, record, { ...record, number: 3, kind: 'thing' }] });
    expect(done.references).toEqual([{ ...place, kind: 'passage' }, record]);
    expect(done.references.map(isRecordReference)).toEqual([false, true]);
    for (const broken of [{ recordType: '' }, { recordType: 5 }, { name: 5 }, { fields: [{ name: 'x' }] }, { recordId: undefined }]) {
      expect(parseDone({ references: [{ ...record, ...broken }] }).references, JSON.stringify(broken)).toEqual([]);
    }
    // A type key this interface does not know yet (a newer backend's) keeps the reference.
    expect(parseDone({ references: [{ ...record, recordType: 'vehicle' }] }).references).toEqual([{ ...record, recordType: 'vehicle' }]);
  });

  it('Story 3.8: reads modelKnowledge, true only when said, and keeps an answer with a model part from being silent', async () => {
    const { parseDone, parseTier } = await import('@/client/conversation');
    expect(parseDone({ stopped: false, silent: true, modelKnowledge: true, references: [] }).modelKnowledge).toBe(true);
    expect(parseDone({ stopped: false, silent: true, modelKnowledge: 'true', references: [] }).modelKnowledge).toBe(false);
    expect(parseDone({ stopped: false, silent: true, references: [] }).modelKnowledge).toBe(false);
    // A model part with no reference is not silent; without it, no reference is.
    expect(parseDone({ stopped: false, silent: false, modelKnowledge: true, references: [] }, true).silent).toBe(false);
    expect(parseDone({ stopped: false, silent: false, modelKnowledge: true, references: [] }, false).silent).toBe(true);
    // The backend's silent wins.
    expect(parseDone({ stopped: false, silent: true, modelKnowledge: true, references: [] }, true).silent).toBe(true);
    expect(parseTier({ tier: 'model', offset: 4 })).toEqual({ tier: 'model', offset: 4 });
    expect(parseTier({ tier: 'MODEL', offset: 4 })).toBeNull();
  });

  it('contract 1.98.0: reads the own tier word, and keeps a turn with a part of the GM\'s own content from being silent', async () => {
    const { parseDone, parseTier, hasMarkedPart, TURN_TIERS, TIERS } = await import('@/client/conversation');
    expect(parseTier({ tier: 'own', offset: 0 })).toEqual({ tier: 'own', offset: 0 });
    expect(parseTier({ tier: 'OWN', offset: 0 })).toBeNull();
    expect(parseTier({ tier: 'own', offset: -1 })).toBeNull();
    // A word this interface does not know is no tier event at all.
    expect(parseTier({ tier: 'table', offset: 0 })).toBeNull();
    expect(TURN_TIERS).toContain('own');
    // A reference never carries it.
    expect(TIERS).not.toContain('own');
    expect(hasMarkedPart([{ tier: 'own', offset: 0 }])).toBe(true);
    expect(hasMarkedPart([{ tier: 'model', offset: 3 }])).toBe(true);
    expect(hasMarkedPart([{ tier: 'campaign', offset: 0 }, { tier: 'system', offset: 9 }])).toBe(false);
    expect(hasMarkedPart([])).toBe(false);
    // No reference and a marked part: shown, with its proposal; no marked part: silent, as before.
    const proposal = { name: 'Margem de crítico', recordType: 'rule' };
    const data = { stopped: false, silent: false, modelKnowledge: false, references: [], kind: 'draft', proposal };
    expect(parseDone(data, true)).toEqual({ stopped: false, silent: false, modelKnowledge: false, references: [], proposal, kind: 'draft' });
    expect(parseDone(data, false)).toMatchObject({ silent: true, proposal: null });
    // The backend's silent wins, and a stopped turn is never silent.
    expect(parseDone({ ...data, silent: true }, true)).toMatchObject({ silent: true, proposal: null });
    expect(parseDone({ ...data, stopped: true, silent: true }, true)).toMatchObject({ stopped: true, silent: false });
  });

  it('contract 1.100.0: reads the roll tier word, which keeps a turn that only rolls dice from being silent', async () => {
    const { parseTier, hasMarkedPart, hasRolls, TIERS } = await import('@/client/conversation');
    expect(parseTier({ tier: 'roll', offset: 0 })).toEqual({ tier: 'roll', offset: 0 });
    expect(TIERS).not.toContain('roll');
    expect(hasMarkedPart([{ tier: 'roll', offset: 0 }])).toBe(true);
    expect(hasRolls([{ tier: 'own', offset: 0 }, { tier: 'roll', offset: 0 }])).toBe(true);
    expect(hasRolls([{ tier: 'own', offset: 0 }, { tier: 'model', offset: 9 }])).toBe(false);
    expect(hasRolls([])).toBe(false);
  });
});

describe('the reference page relay and the browser fetcher (Story 2.7)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const PAGE = {
    page: 13,
    pageTotal: 14,
    picture: { width: 1545, height: 2000 },
    lines: [{ text: 'Fire Bolt', box: [0.1, 0.2, 0.9, 0.25] }],
    text: null,
    passages: [{ id: '0190a0b0-0000-7000-8000-000000000009', boxes: [[0.1, 0.2, 0.9, 0.3]] }],
    outcome: 'read_directly',
  };
  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;

  async function read(headers: Record<string, string>, id = TURN, number = '1', page = '13'): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const { GET } = await import('@/app/api/v1/turns/[id]/references/[number]/pages/[page]/route');
    const request = new NextRequest(`http://gm.test/api/v1/turns/${id}/references/${number}/pages/${page}`, { headers: { host: 'gm.test', ...headers } });
    return GET(request, { params: Promise.resolve({ id, number, page }) });
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  it('reads the page through the typed client with the session, never stored', async () => {
    const backend = await useBackend({ [`GET /api/v1/turns/${TURN}/references/1/pages/13`]: { status: 200, body: PAGE } });

    const answer = await read({ 'sec-fetch-site': 'same-origin', cookie });

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual(PAGE);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
    expect(backend.calls).toHaveLength(1);
    expect(backend.calls[0]!.url).toBe(`/api/v1/turns/${TURN}/references/1/pages/13`);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(backend.calls[0]!.headers.cookie).toBeUndefined();
  });

  it('drops another origin, a malformed id or number and no session without reaching the backend', async () => {
    const backend = await useBackend({});
    expect((await read({ origin: 'http://evil.test', cookie })).status).toBe(403);
    for (const [id, number, page] of [
      ['nope', '1', '13'],
      [TURN, '0', '13'],
      [TURN, '01', '13'],
      [TURN, 'x', '13'],
      [TURN, '1', '0'],
      [TURN, '1', '-1'],
      [TURN, '1', '1.5'],
      [TURN, '1', '99999999'],
    ] as const) {
      const refused = await read({ origin: 'http://gm.test', cookie }, id, number, page);
      expect(refused.status, `${id} ${number} ${page}`).toBe(404);
      expect(await refused.json()).toMatchObject({ code: 'request.not_found' });
    }
    expect((await read({ origin: 'http://gm.test' })).status).toBe(401);
    expect(backend.calls).toEqual([]);
  });

  it('passes a removed source or another owner\'s turn on as not found', async () => {
    await useBackend({
      [`GET /api/v1/turns/${TURN}/references/1/pages/13`]: { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {} } },
    });
    const refused = await read({ origin: 'http://gm.test', cookie });
    expect(refused.status).toBe(404);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
  });

  it('fetches from the relay on this site: the page, or null for a refusal, a malformed answer or no answer', async () => {
    const { fetchReferencePage, referencePictureUrl } = await import('@/client/conversation');
    const send = vi.fn(async () => Response.json(PAGE));
    vi.stubGlobal('fetch', send);
    expect(await fetchReferencePage(TURN, 1, 13)).toEqual(PAGE);
    expect(send).toHaveBeenCalledWith(`/api/v1/turns/${TURN}/references/1/pages/13`, expect.objectContaining({ cache: 'no-store' }));
    const text = { ...PAGE, picture: null, lines: [], text: 'abc', passages: [{ id: 'p', range: [0, 2] }] };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(text)));
    expect(await fetchReferencePage(TURN, 1, 2)).toEqual(text);

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'request.not_found' }, { status: 404 })));
    expect(await fetchReferencePage(TURN, 1, 13)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...PAGE, lines: [{ text: 1 }] })));
    expect(await fetchReferencePage(TURN, 1, 13)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...PAGE, passages: [{ id: 'p', boxes: [[1, 2]] }] })));
    expect(await fetchReferencePage(TURN, 1, 13)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await fetchReferencePage(TURN, 1, 13)).toBeNull();
    expect(referencePictureUrl(TURN, 2, 7)).toBe(`/api/v1/turns/${TURN}/references/2/pages/7/picture`);
  });
});

describe('the current conversation relay and the indexing fetcher (the indexing notice)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const CURRENT = {
    campaignId: CAMPAIGN,
    hasSources: true,
    indexing: { remaining: 2000 },
    indexingFailed: { passages: 200, retrying: true },
  };
  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;

  async function read(headers: Record<string, string>): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const { GET } = await import('@/app/api/v1/conversations/current/route');
    return GET(new NextRequest('http://gm.test/api/v1/conversations/current', { headers: { host: 'gm.test', ...headers } }));
  }

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  it('reads the current conversation through the typed client with the session, never stored', async () => {
    const backend = await useBackend({ 'GET /api/v1/conversations/current': { status: 200, body: CURRENT } });

    const answer = await read({ 'sec-fetch-site': 'same-origin', cookie, traceparent: TRACEPARENT });

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual(CURRENT);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
    expect(backend.calls).toHaveLength(1);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(backend.calls[0]!.headers.cookie).toBeUndefined();
  });

  it('drops another origin and answers 401 with no session, without reaching the backend', async () => {
    const backend = await useBackend({});
    const foreign = await read({ origin: 'http://evil.test', cookie });
    expect(foreign.status).toBe(403);
    expect(await foreign.json()).toMatchObject({ code: 'request.cross_origin' });
    const signedOut = await read({ origin: 'http://gm.test' });
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get('cache-control')).toBe('no-store');
    expect(await signedOut.json()).toMatchObject({ code: 'session.required' });
    expect(backend.calls).toEqual([]);
  });

  it('passes no campaign on as not found, and an unreachable backend as unavailable', async () => {
    await useBackend({
      'GET /api/v1/conversations/current': { status: 404, body: { status: 404, category: 'request', code: 'request.not_found', params: {} } },
    });
    const missing = await read({ origin: 'http://gm.test', cookie });
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toBe('application/problem+json');
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    const down = await read({ origin: 'http://gm.test', cookie });
    expect(down.status).toBe(503);
  });

  it('fetches both values from the relay on this site, each null when there is none, or failed for anything else', async () => {
    const { fetchIndexing } = await import('@/client/conversation');
    const send = vi.fn(async () => Response.json(CURRENT));
    vi.stubGlobal('fetch', send);
    expect(await fetchIndexing()).toEqual({ kind: 'read', remaining: 2000, failed: { passages: 200, retrying: true } });
    expect(send).toHaveBeenCalledWith('/api/v1/conversations/current', expect.objectContaining({ cache: 'no-store', credentials: 'same-origin' }));

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...CURRENT, indexing: null })));
    expect(await fetchIndexing()).toEqual({ kind: 'read', remaining: null, failed: { passages: 200, retrying: true } });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...CURRENT, indexingFailed: { passages: 1, retrying: false } })));
    expect(await fetchIndexing()).toEqual({ kind: 'read', remaining: 2000, failed: { passages: 1, retrying: false } });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...CURRENT, indexing: null, indexingFailed: null })));
    expect(await fetchIndexing()).toEqual({ kind: 'read', remaining: null, failed: null });
    for (const answer of [
      Response.json({ status: 503, code: 'server.unavailable' }, { status: 503 }),
      Response.json({ ...CURRENT, indexing: { remaining: 0 } }),
      Response.json({ ...CURRENT, indexing: { remaining: 1.5 } }),
      Response.json({ ...CURRENT, indexing: { remaining: '7' } }),
      Response.json({ ...CURRENT, indexing: 7 }),
      Response.json({ ...CURRENT, indexingFailed: { passages: 0, retrying: true } }),
      Response.json({ ...CURRENT, indexingFailed: { passages: 3, retrying: 'yes' } }),
      Response.json({ ...CURRENT, indexingFailed: { passages: 3 } }),
      Response.json({ ...CURRENT, indexingFailed: 3 }),
      Response.json({ campaignId: CAMPAIGN, hasSources: true }),
      new Response('not json', { status: 200 }),
    ]) {
      vi.stubGlobal('fetch', vi.fn(async () => answer));
      expect(await fetchIndexing()).toEqual({ kind: 'failed' });
    }
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await fetchIndexing()).toEqual({ kind: 'failed' });
  });
});

describe('the rule check relays (Story 7.5 part B)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const CHECK = '0190a0b0-0000-7000-8000-000000000a01';
  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;
  const READ = { id: CHECK, state: 'done', version: null, conflicts: [] };

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  async function start(body: string, headers: Record<string, string>, id = CAMPAIGN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/campaigns/[id]/rule-checks/route');
    const request = new NextRequest(`http://gm.test/api/v1/campaigns/${id}/rule-checks`, {
      method: 'POST',
      body,
      headers: { host: 'gm.test', 'content-type': 'application/json', ...headers },
    });
    return route.POST(request, { params: Promise.resolve({ id }) });
  }

  async function read(headers: Record<string, string>, id = CHECK): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/rule-checks/[id]/route');
    const request = new NextRequest(`http://gm.test/api/v1/rule-checks/${id}`, { headers: { host: 'gm.test', ...headers } });
    return route.GET(request, { params: Promise.resolve({ id }) });
  }

  it('starts a check of the typed rule and reads it through the typed client with the session, never cached', async () => {
    const backend = await useBackend({
      [`POST /api/v1/campaigns/${CAMPAIGN}/rule-checks`]: { status: 202, body: { id: CHECK } },
      [`GET /api/v1/rule-checks/${CHECK}`]: { status: 200, body: READ },
    });
    const rule = { name: 'Sem ataques', fields: [{ name: 'Alcance', value: 'Corpo a corpo' }], content: 'Nunca.' };
    const started = await start(JSON.stringify(rule), { origin: 'http://gm.test', cookie });
    expect(started.status).toBe(202);
    expect(started.headers.get('cache-control')).toBe('no-store');
    expect(await started.json()).toEqual({ id: CHECK });
    expect(JSON.parse(backend.calls[0]!.body)).toEqual(rule);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(started.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(started.headers.get('strict-transport-security')).toBeNull();
    const answered = await read({ origin: 'https://gm.test', cookie, 'x-forwarded-proto': 'https' });
    expect(answered.status).toBe(200);
    expect(answered.headers.get('cache-control')).toBe('no-store');
    expect(answered.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(answered.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(answered.headers.get('strict-transport-security')).toBe('max-age=15552000');
    expect(await answered.json()).toEqual(READ);
    expect(backend.calls[1]!.headers['x-session-token']).toBe(SESSION);
  });

  it("passes the backend's refusal on as it is", async () => {
    const problem = { type: 'urn:gmshield:problem:request.not_found', title: 'x', status: 404, category: 'request', code: 'request.not_found', params: {}, traceId: 't' };
    await useBackend({ [`GET /api/v1/rule-checks/${CHECK}`]: { status: 404, body: problem } });
    const refused = await read({ origin: 'http://gm.test', cookie });
    expect(refused.status).toBe(404);
    expect(await refused.json()).toMatchObject({ code: 'request.not_found' });
  });

  it('answers 421 to a host the site does not serve, before anything else (F13)', async () => {
    const backend = await useBackend({});
    vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', 'app.gmshield.example');
    const output = captureOutput();
    const started = await start(JSON.stringify({ name: 'Regra', fields: [] }), { origin: 'http://gm.test', cookie });
    expect(started.status).toBe(421);
    expect(await started.json()).toMatchObject({ code: 'request.misdirected' });
    expect((await read({ origin: 'http://gm.test', cookie })).status).toBe(421);
    expect(backend.calls).toEqual([]);
    expect(output.raw()).not.toContain('gm.test');
    vi.restoreAllMocks();
  });

  it('refuses another origin, an id that is not one, no session and a malformed body without reaching the backend', async () => {
    const backend = await useBackend({});
    const body = JSON.stringify({ name: 'Regra', fields: [] });
    expect((await start(body, { origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await start(body, { origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
    expect((await start(body, { origin: 'http://gm.test' })).status).toBe(401);
    for (const broken of ['nope', '[]', 'null', '{"name":"R"}', '{"name":5,"fields":[]}', '{"name":"R","fields":[{"name":"a"}]}', '{"name":"R","fields":[5]}', '{"name":"R","fields":[],"content":7}']) {
      const refused = await start(broken, { origin: 'http://gm.test', cookie });
      expect(refused.status, broken).toBe(400);
      expect(await refused.json()).toMatchObject({ code: 'request.invalid' });
    }
    expect((await read({ origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await read({ origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
    expect((await read({ origin: 'http://gm.test' })).status).toBe(401);
    expect(backend.calls).toEqual([]);
  });

  it("the browser's calls go to the relays on this site: the id or the check, else the problem or the generic one", async () => {
    const { readRuleCheck, startRuleCheck } = await import('@/client/ruleCheck');
    const send = vi.fn(async () => new Response(JSON.stringify({ id: CHECK }), { status: 202 }));
    vi.stubGlobal('fetch', send);
    expect(await startRuleCheck(CAMPAIGN, { name: 'R', fields: [], content: '' })).toEqual({ ok: true, id: CHECK });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/campaigns/${CAMPAIGN}/rule-checks`, expect.objectContaining({ method: 'POST', cache: 'no-store' }));
    expect(JSON.parse((send.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ name: 'R', fields: [], content: null });
    const reading = vi.fn(async () => new Response(JSON.stringify(READ), { status: 200 }));
    vi.stubGlobal('fetch', reading);
    expect(await readRuleCheck(CHECK)).toEqual({ ok: true, check: READ });
    expect(reading).toHaveBeenLastCalledWith(`/api/v1/rule-checks/${CHECK}`, expect.objectContaining({ cache: 'no-store' }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: CHECK, state: 'odd' }), { status: 200 })));
    expect(await readRuleCheck(CHECK)).toMatchObject({ ok: false, status: 503 });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await startRuleCheck(CAMPAIGN, { name: 'R', fields: [], content: 'x' })).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });
  });
});

describe('the balance check relays (Story 7.6 part B)', () => {
  let scripted: Scripted | undefined;
  afterEach(async () => {
    await scripted?.close();
    scripted = undefined;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const CHECK = '0190a0b0-0000-7000-8000-000000000a02';
  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;
  const READ = { id: CHECK, state: 'done', version: null, outcome: 'no_level', records: [], values: [] };

  function useBackend(routes: Parameters<typeof startScripted>[0]) {
    return startScripted(routes).then((running) => {
      scripted = running;
      vi.stubEnv('GMSHIELD_MODE', '');
      vi.stubEnv('GMSHIELD_BACKEND_URL', running.url);
      vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
      return running;
    });
  }

  async function start(body: string, headers: Record<string, string>, id = CAMPAIGN): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/campaigns/[id]/balance-checks/route');
    const request = new NextRequest(`http://gm.test/api/v1/campaigns/${id}/balance-checks`, {
      method: 'POST',
      body,
      headers: { host: 'gm.test', 'content-type': 'application/json', ...headers },
    });
    return route.POST(request, { params: Promise.resolve({ id }) });
  }

  async function read(headers: Record<string, string>, id = CHECK): Promise<Response> {
    const { NextRequest } = await import('next/server');
    const route = await import('@/app/api/v1/balance-checks/[id]/route');
    const request = new NextRequest(`http://gm.test/api/v1/balance-checks/${id}`, { headers: { host: 'gm.test', ...headers } });
    return route.GET(request, { params: Promise.resolve({ id }) });
  }

  it("starts a check of the draft's content and reads it through the typed client with the session, never cached", async () => {
    const backend = await useBackend({
      [`POST /api/v1/campaigns/${CAMPAIGN}/balance-checks`]: { status: 202, body: { id: CHECK } },
      [`GET /api/v1/balance-checks/${CHECK}`]: { status: 200, body: READ },
    });
    const typed = { name: 'Espada', recordType: 'item', fields: [{ name: 'Bônus', value: '+3' }], content: 'Uma espada.' };
    const started = await start(JSON.stringify(typed), { origin: 'http://gm.test', cookie });
    expect(started.status).toBe(202);
    expect(started.headers.get('cache-control')).toBe('no-store');
    expect(await started.json()).toEqual({ id: CHECK });
    expect(JSON.parse(backend.calls[0]!.body)).toEqual(typed);
    expect(backend.calls[0]!.headers['x-session-token']).toBe(SESSION);
    const answered = await read({ origin: 'http://gm.test', cookie });
    expect(answered.status).toBe(200);
    expect(answered.headers.get('cache-control')).toBe('no-store');
    expect(await answered.json()).toEqual(READ);
    expect(backend.calls[1]!.headers['x-session-token']).toBe(SESSION);
  });

  it("passes the backend's refusal on as it is", async () => {
    const problem = { type: 'urn:gmshield:problem:balance_check.not_offered', title: 'x', status: 400, category: 'balance_check', code: 'balance_check.not_offered', params: {}, traceId: 't' };
    await useBackend({ [`POST /api/v1/campaigns/${CAMPAIGN}/balance-checks`]: { status: 400, body: problem } });
    const refused = await start(JSON.stringify({ name: 'Nota', recordType: 'note', fields: [] }), { origin: 'http://gm.test', cookie });
    expect(refused.status).toBe(400);
    expect(refused.headers.get('content-type')).toContain('application/problem+json');
    expect(await refused.json()).toMatchObject({ code: 'balance_check.not_offered' });
  });

  it('refuses another origin, an id that is not one, no session and a malformed body without reaching the backend', async () => {
    const backend = await useBackend({});
    const body = JSON.stringify({ name: 'Espada', recordType: 'item', fields: [] });
    expect((await start(body, { origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await start(body, { origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
    expect((await start(body, { origin: 'http://gm.test' })).status).toBe(401);
    for (const broken of ['nope', '[]', 'null', '{"name":"E","fields":[]}', '{"name":"E","recordType":5,"fields":[]}', '{"name":"E","recordType":"item"}', '{"name":"E","recordType":"item","fields":[{"value":"a"}]}', '{"name":"E","recordType":"item","fields":[],"content":7}']) {
      const refused = await start(broken, { origin: 'http://gm.test', cookie });
      expect(refused.status, broken).toBe(400);
      expect(await refused.json()).toMatchObject({ code: 'request.invalid' });
    }
    expect((await read({ origin: 'http://evil.test', cookie })).status).toBe(403);
    expect((await read({ origin: 'http://gm.test', cookie }, 'nope')).status).toBe(404);
    expect((await read({ origin: 'http://gm.test' })).status).toBe(401);
    expect(backend.calls).toEqual([]);
  });

  it("the browser's calls go to the relays on this site: the id or the check, else the problem or the generic one", async () => {
    const { readBalanceCheck, startBalanceCheck } = await import('@/client/balanceCheck');
    const send = vi.fn(async () => new Response(JSON.stringify({ id: CHECK }), { status: 202 }));
    vi.stubGlobal('fetch', send);
    expect(await startBalanceCheck(CAMPAIGN, { name: 'E', recordType: 'item', fields: [], content: '' })).toEqual({ ok: true, id: CHECK });
    expect(send).toHaveBeenLastCalledWith(`/api/v1/campaigns/${CAMPAIGN}/balance-checks`, expect.objectContaining({ method: 'POST', cache: 'no-store' }));
    expect(JSON.parse((send.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ name: 'E', recordType: 'item', fields: [], content: null });
    const verdict = {
      id: CHECK,
      state: 'done',
      version: 1,
      outcome: 'verdict',
      level: 'incomum',
      records: [{ number: 1, recordId: CHECK, recordType: 'item', name: 'Adaga', reference: {} }],
      values: [{ name: 'Bônus', verdict: 'above', explanation: 'Acima.' }],
    };
    for (const check of [READ, verdict]) {
      const reading = vi.fn(async () => new Response(JSON.stringify(check), { status: 200 }));
      vi.stubGlobal('fetch', reading);
      expect(await readBalanceCheck(CHECK)).toEqual({ ok: true, check });
      expect(reading).toHaveBeenLastCalledWith(`/api/v1/balance-checks/${CHECK}`, expect.objectContaining({ cache: 'no-store' }));
    }
    for (const odd of [{ ...READ, state: 'odd' }, { ...READ, outcome: 'odd' }, { ...verdict, values: [{ name: 'B', verdict: 'high', explanation: 'x' }] }, { ...READ, records: 'x' }, { ...READ, level: 5 }]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(odd), { status: 200 })));
      expect(await readBalanceCheck(CHECK)).toMatchObject({ ok: false, status: 503 });
    }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 'request.not_found' }), { status: 404 })));
    expect(await readBalanceCheck(CHECK)).toEqual({ ok: false, status: 404, problem: { code: 'request.not_found' } });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await startBalanceCheck(CAMPAIGN, { name: 'E', recordType: 'item', fields: [], content: 'x' })).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });
    expect(await readBalanceCheck(CHECK)).toMatchObject({ ok: false, problem: { code: 'server.unavailable' } });
  });
});
