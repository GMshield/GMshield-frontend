import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { captureOutput } from './support/capture';
import { closedAddress, startScripted, type Scripted } from './support/servers';

const { NextRequest } = await import('next/server');
const route = await import('@/app/api/v1/materials/[id]/original/route');
const { originalHeaders, originalPath, relayOriginal } = await import('@/server/backend/original-relay');
const { originalHref } = await import('@/components/MaterialOriginalLink');

const CREDENTIAL = 'configured-service-credential-0123456789';
const SESSION = 'sessionTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TRACEPARENT = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
const SITE = 'http://localhost:3000';
const MATERIAL = '0190a0b0-0000-7000-8000-000000000003';
const PATH = `/api/v1/materials/${MATERIAL}/original`;
const DISPOSITION = "attachment; filename=\"Livro do Jogador.pdf\"; filename*=UTF-8''Livro%20do%20Jogador.pdf";

function request(id: string = MATERIAL, headers: Record<string, string> = {}) {
  return new NextRequest(`${SITE}/api/v1/materials/${id}/original`, {
    headers: { cookie: `__Host-gmshield-session=${SESSION}.4102444800`, ...headers },
  });
}

const params = (id: string = MATERIAL) => ({ params: Promise.resolve({ id }) });

/** A PDF's first bytes, then a pattern. */
function pdf(size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(size));
  bytes.set(new TextEncoder().encode('%PDF-1.7\n'));
  for (let i = 9; i < size; i++) {
    bytes[i] = (i * 13) % 256;
  }
  return bytes;
}

/** "Baixar original" (Story 8.6 part A): the relay of `GET /api/v1/materials/{id}/original`, as Next.js calls it. */
describe('original route', () => {
  let backend: Scripted | undefined;
  beforeEach(() => {
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', CREDENTIAL);
  });
  afterEach(async () => {
    await backend?.close();
    backend = undefined;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('runs on the Node runtime and is never cached', () => {
    expect(route.runtime).toBe('nodejs');
    expect(route.dynamic).toBe('force-dynamic');
  });

  it('maps only a material id to the backend path, which is also the link of the page', () => {
    expect(originalPath(MATERIAL)).toBe(PATH);
    expect(originalHref(MATERIAL)).toBe(PATH);
    for (const id of ['abc', '..', `${MATERIAL}/..`, `${MATERIAL}?x=1`, '', 'not-a-uuid']) {
      expect(originalPath(id), id).toBeNull();
    }
  });

  it('relays the session as X-Session-Token and the file back as an attachment, with no other header of either side', async () => {
    backend = await startScripted({
      [`GET ${PATH}`]: {
        status: 200,
        body: '%PDF-1.7',
        contentType: 'application/pdf',
        headers: { 'content-disposition': DISPOSITION, 'x-secret': 'never relayed', 'accept-ranges': 'bytes', 'set-cookie': 'a=b' },
      },
    });
    vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
    const output = captureOutput();

    const answer = await route.GET(request(MATERIAL, { traceparent: TRACEPARENT, authorization: 'Bearer browser', range: 'bytes=0-1', 'x-session-token': 'forged' }), params());

    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('%PDF-1.7');
    expect(answer.headers.get('content-type')).toBe('application/pdf');
    expect(answer.headers.get('content-disposition')).toBe(DISPOSITION);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
    for (const dropped of ['x-secret', 'accept-ranges', 'set-cookie']) {
      expect(answer.headers.get(dropped), dropped).toBeNull();
    }
    const call = backend.calls[0]!;
    expect(call.url).toBe(PATH);
    expect(call.headers['x-session-token']).toBe(SESSION);
    expect(call.headers.authorization).toBe(`Bearer ${CREDENTIAL}`);
    expect(String(call.headers.traceparent)).toMatch(/^00-4bf92f3577b34da6a3ce929d0e0e4736-[0-9a-f]{16}-01$/);
    expect(call.headers.cookie).toBeUndefined();
    expect(call.headers.range).toBeUndefined();
    // The line names the status only, never the file or its name.
    const lines = output.lines();
    expect(lines).toContainEqual(expect.objectContaining({ event: 'original.relayed', backendStatus: 200 }));
    expect(JSON.stringify(lines)).not.toContain('Livro');
  });

  it('passes the body through as a stream, never buffered', async () => {
    const file = pdf(300_000);
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= file.length) {
          controller.close();
          return;
        }
        controller.enqueue(file.subarray(pulled, pulled + 65_536));
        pulled += 65_536;
      },
    });
    const backendBody = new Response(stream, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Length': String(file.length), 'Content-Disposition': DISPOSITION } });
    const fake = vi.fn(async () => backendBody);
    vi.stubEnv('GMSHIELD_BACKEND_URL', 'http://backend.invalid:8080');
    captureOutput();

    const answer = await relayOriginal({ headers: new Headers(), signal: new AbortController().signal, sessionCookie: `${SESSION}.4102444800` }, MATERIAL, { fetch: fake as unknown as typeof fetch });

    // The relay answered before reading the file: the backend's stream is the answer's body, read only by its reader.
    expect(answer.status).toBe(200);
    expect(pulled).toBeLessThan(file.length);
    expect(answer.body).not.toBeNull();
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(file);
    expect(answer.headers.get('content-length')).toBe('300000');
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://backend.invalid:8080${PATH}`);
    expect(init.method).toBe('GET');
    expect(init.cache).toBe('no-store');
    expect(init.redirect).toBe('error');
    expect([...new Headers(init.headers).keys()].sort()).toEqual(['authorization', 'traceparent', 'x-session-token']);
  });

  it('keeps a text or Markdown type, and sends any other type as an octet stream without a name', () => {
    const headers = (type: string, disposition: string | null = DISPOSITION) =>
      new Headers({ 'content-type': type, ...(disposition === null ? {} : { 'content-disposition': disposition }) });
    expect(originalHeaders(headers('text/plain;charset=UTF-8'), true).get('content-type')).toBe('text/plain;charset=UTF-8');
    expect(originalHeaders(headers('text/markdown; charset=utf-8'), true).get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(originalHeaders(headers('text/html'), true).get('content-type')).toBe('application/octet-stream');
    // Only an attachment of printable ASCII is passed on; an inline one, or one that could add a header, is dropped.
    expect(originalHeaders(headers('application/pdf', 'inline; filename="x.pdf"'), true).get('content-disposition')).toBeNull();
    expect(originalHeaders(headers('application/pdf', 'attachment; filename="xé.pdf"'), true).get('content-disposition')).toBeNull();
    // The longest name a material may have (255 code points), all CJK, as the backend encodes it: ASCII fallback, then
    // 9 characters per code point in filename*; over 2,000 characters, still kept.
    const name = `${'書'.repeat(251)}.pdf`;
    const long = `attachment; filename="${'_'.repeat(251)}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`;
    expect(long.length).toBeGreaterThan(2000);
    expect(originalHeaders(headers('application/pdf', long), true).get('content-disposition')).toBe(long);
    // A 2 GiB length is kept.
    expect(originalHeaders(new Headers({ 'content-type': 'application/pdf', 'content-length': '2147483648' }), true).get('content-length')).toBe('2147483648');
  });

  it("passes the backend's not found and the session refusal through as problems, with no file name", async () => {
    const OTHER = '0190a0b0-0000-7000-8000-000000000999';
    backend = await startScripted({
      [`GET ${PATH}`]: {
        status: 404,
        body: { status: 404, category: 'request', code: 'request.not_found', params: {} },
        contentType: 'application/problem+json',
        headers: { 'content-disposition': DISPOSITION },
      },
      [`GET /api/v1/materials/${OTHER}/original`]: {
        status: 401,
        body: { status: 401, category: 'session', code: 'session.required', params: {} },
        contentType: 'application/problem+json',
      },
    });
    vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
    captureOutput();

    const missing = await route.GET(request(), params());
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toBe('application/problem+json');
    expect(missing.headers.get('content-disposition')).toBeNull();
    expect(missing.headers.get('cache-control')).toBe('no-store');
    expect((await missing.json()).code).toBe('request.not_found');

    const signedOut = await route.GET(new NextRequest(`${SITE}/api/v1/materials/${OTHER}/original`), params(OTHER));
    expect(signedOut.status).toBe(401);
    expect((await signedOut.json()).code).toBe('session.required');
    expect(backend.calls[1]!.headers['x-session-token']).toBeUndefined();
  });

  it('answers a malformed id as not found without reaching the backend', async () => {
    backend = await startScripted({});
    vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
    captureOutput();
    for (const id of ['abc', '..', 'not-a-uuid']) {
      const answer = await route.GET(request(id), params(id));
      expect(answer.status, id).toBe(404);
      expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
      expect((await answer.json()).code).toBe('request.not_found');
    }
    expect(backend.calls).toEqual([]);
  });

  it('answers unavailable when the backend does not answer', async () => {
    vi.stubEnv('GMSHIELD_BACKEND_URL', await closedAddress());
    const output = captureOutput();

    const answer = await route.GET(request(), params());

    expect(answer.status).toBe(503);
    expect((await answer.json()).code).toBe('server.unavailable');
    expect(output.lines()).toContainEqual(expect.objectContaining({ level: 'WARN', event: 'original.backend_unreachable' }));
  });
});
