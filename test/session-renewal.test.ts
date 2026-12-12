import type { HttpRequest, HttpResponse, HttpStack } from 'tus-js-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RENEWAL_PATH, asksForRenewal, fetchRenewing, renewSession } from '@/client/session-renewal';
import { SessionRenewingHttpStack } from '@/client/upload/renewal-stack';

const REQUIRED = { status: 401, category: 'session', code: 'session.renewal_required', params: {} };
const ENDED = { status: 401, category: 'session', code: 'session.ended', params: {} };

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/problem+json' } });
}

/** A `fetch` that answers each call from a script, the renewal apart, and records what it was asked. */
function scriptedFetch(answers: Response[], renewal: () => Response | Promise<Response> = () => new Response(null, { status: 204 })) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  let renewals = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === RENEWAL_PATH) {
      renewals++;
      expect(init?.method).toBe('POST');
      return renewal();
    }
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
    return answers.shift() ?? json(500);
  });
  return { calls, renewals: () => renewals };
}

afterEach(() => vi.unstubAllGlobals());

describe('a browser call refused because the session must be renewed', () => {
  it('renews and is sent again with the same request, once', async () => {
    const { calls, renewals } = scriptedFetch([json(401, REQUIRED), json(201, { id: 't1' })]);
    const response = await fetchRenewing('/api/v1/campaigns/c1/turns', { method: 'POST', body: '{"question":"q"}' });
    expect(response.status).toBe(201);
    expect(renewals()).toBe(1);
    expect(calls).toEqual(Array.from({ length: 2 }, () => ({ url: '/api/v1/campaigns/c1/turns', method: 'POST', body: '{"question":"q"}' })));
  });

  it('a second refusal is returned as it is: no loop', async () => {
    const { calls, renewals } = scriptedFetch([json(401, REQUIRED), json(401, REQUIRED)]);
    const response = await fetchRenewing('/api/v1/spending');
    expect([response.status, renewals(), calls.length]).toEqual([401, 1, 2]);
    expect(await response.json()).toMatchObject({ code: 'session.renewal_required' });
  });

  it('a renewal that fails leaves the refusal, still readable, and sends nothing again', async () => {
    const { calls } = scriptedFetch([json(401, REQUIRED)], () => json(401, ENDED));
    const response = await fetchRenewing('/api/v1/spending');
    expect(calls).toHaveLength(1);
    expect(await response.json()).toMatchObject({ code: 'session.renewal_required' });
  });

  it('another 401, a 401 with no problem in it and any other status never renew', async () => {
    for (const answer of [json(401, ENDED), new Response('no', { status: 401 }), json(403, REQUIRED), json(200, {})]) {
      const { calls, renewals } = scriptedFetch([answer]);
      expect((await fetchRenewing('/api/v1/spending')).status).toBe(answer.status);
      expect([renewals(), calls.length]).toEqual([0, 1]);
    }
  });

  it('calls refused at the same moment share one renewal', async () => {
    let grant: (response: Response) => void = () => undefined;
    const { calls, renewals } = scriptedFetch(
      [json(401, REQUIRED), json(401, REQUIRED), json(401, REQUIRED), json(200, {}), json(200, {}), json(200, {})],
      () => new Promise((resolve) => (grant = resolve)),
    );
    const three = [1, 2, 3].map((n) => fetchRenewing(`/api/v1/x/${n}`));
    await new Promise((resolve) => setTimeout(resolve, 0));
    grant(new Response(null, { status: 204 }));
    expect((await Promise.all(three)).map((response) => response.status)).toEqual([200, 200, 200]);
    expect([renewals(), calls.length]).toEqual([1, 6]);
    // The next refusal renews again: nothing of the finished renewal is kept.
    const again = renewSession();
    grant(json(401, ENDED));
    expect(await again).toBe(false);
    expect(renewals()).toBe(2);
  });

  it('refuses an address that is not one of this site\'s relays', async () => {
    const { calls } = scriptedFetch([]);
    for (const address of ['https://example.invalid/api/v1/x', '//example.invalid/api/v1/x', '/session/renew', 'api/v1/x']) {
      await expect(fetchRenewing(address)).rejects.toThrow(TypeError);
    }
    expect(calls).toHaveLength(0);
  });

  it('says which answers ask for a renewal', () => {
    expect(asksForRenewal(401, REQUIRED)).toBe(true);
    expect(asksForRenewal(401, ENDED)).toBe(false);
    expect(asksForRenewal(401, null)).toBe(false);
    expect(asksForRenewal(401, null, true)).toBe(true);
    expect(asksForRenewal(403, REQUIRED, true)).toBe(false);
  });
});

describe('an upload request refused because the session must be renewed', () => {
  type Answer = { status: number; body?: unknown };
  function scriptedStack(answers: Answer[]) {
    const sent: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
    const progress: unknown[] = [];
    const stack: HttpStack = {
      getName: () => 'scripted',
      createRequest(method, url) {
        const headers: Record<string, string> = {};
        const request: HttpRequest = {
          getMethod: () => method,
          getURL: () => url,
          setHeader: (name, value) => void (headers[name] = value),
          getHeader: (name) => headers[name],
          setProgressHandler: (handler) => void progress.push(handler),
          async send(body) {
            sent.push({ method, url, headers: { ...headers }, body });
            const answer = answers.shift() ?? { status: 500 };
            const response: HttpResponse = {
              getStatus: () => answer.status,
              getHeader: () => undefined,
              getBody: () => (answer.body === undefined ? '' : JSON.stringify(answer.body)),
              getUnderlyingObject: () => null,
            };
            return response;
          },
          abort: async () => undefined,
          getUnderlyingObject: () => null,
        };
        return request;
      },
    };
    return { stack, sent, progress };
  }

  it.each(['POST', 'PATCH'])('a %s renews and is sent again with its headers, body and progress handler', async (method) => {
    const { stack, sent, progress } = scriptedStack([{ status: 401, body: REQUIRED }, { status: 204 }]);
    const renew = vi.fn(async () => true);
    const request = new SessionRenewingHttpStack(stack, renew).createRequest(method, '/u');
    const handler = () => undefined;
    request.setHeader('Upload-Offset', '5');
    request.setProgressHandler(handler);
    expect((await request.send('part')).getStatus()).toBe(204);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(Array.from({ length: 2 }, () => ({ method, url: '/u', headers: { 'Upload-Offset': '5' }, body: 'part' })));
    expect(progress).toEqual([handler, handler]);
  });

  it('a HEAD, which has no body, is tried through a renewal on any 401', async () => {
    const { stack, sent } = scriptedStack([{ status: 401 }, { status: 200 }]);
    const response = await new SessionRenewingHttpStack(stack, async () => true).createRequest('HEAD', '/u').send(null);
    expect([response.getStatus(), sent.length]).toEqual([200, 2]);
  });

  it('a second refusal, a failed renewal, another 401 and another status pass through', async () => {
    const twice = scriptedStack([{ status: 401, body: REQUIRED }, { status: 401, body: REQUIRED }]);
    expect((await new SessionRenewingHttpStack(twice.stack, async () => true).createRequest('PATCH', '/u').send(null)).getStatus()).toBe(401);
    expect(twice.sent).toHaveLength(2);

    const failed = scriptedStack([{ status: 401, body: REQUIRED }]);
    expect((await new SessionRenewingHttpStack(failed.stack, async () => false).createRequest('PATCH', '/u').send(null)).getStatus()).toBe(401);
    expect(failed.sent).toHaveLength(1);

    for (const answer of [{ status: 401, body: ENDED }, { status: 401 }, { status: 409 }, { status: 204 }]) {
      const { stack, sent } = scriptedStack([answer]);
      const renew = vi.fn(async () => true);
      expect((await new SessionRenewingHttpStack(stack, renew).createRequest('PATCH', '/u').send(null)).getStatus()).toBe(answer.status);
      expect(renew).not.toHaveBeenCalled();
      expect(sent).toHaveLength(1);
    }
  });

  it('aborted during the renewal, it sends nothing more', async () => {
    const { stack, sent } = scriptedStack([{ status: 401, body: REQUIRED }]);
    let grant: (renewed: boolean) => void = () => undefined;
    const request = new SessionRenewingHttpStack(stack, () => new Promise((resolve) => (grant = resolve))).createRequest('PATCH', '/u');
    const done = request.send(null);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await request.abort();
    grant(true);
    expect((await done).getStatus()).toBe(401);
    expect(sent).toHaveLength(1);
  });
});
