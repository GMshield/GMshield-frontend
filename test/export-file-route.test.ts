import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { captureOutput } from './support/capture';
import { closedAddress, startScripted, type Scripted } from './support/servers';

const { NextRequest } = await import('next/server');
const route = await import('@/app/api/v1/account/exports/[id]/file/route');
const { exportFileHeaders, exportFilePath, relayDataExport } = await import('@/server/backend/data-export-relay');
const { exportFileHref } = await import('@/server/data-export');

const CREDENTIAL = 'configured-service-credential-0123456789';
const SESSION = 'sessionTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TRACEPARENT = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
const SITE = 'http://localhost:3000';
const EXPORT = '0190a0b0-0000-7000-8000-0000000000e1';
const PATH = `/api/v1/account/exports/${EXPORT}/file`;
const DISPOSITION = "attachment; filename=\"gmshield-export-2026-12-01.zip\"; filename*=UTF-8''gmshield-export-2026-12-01.zip";

function request(id: string = EXPORT, headers: Record<string, string> = {}) {
  return new NextRequest(`${SITE}/api/v1/account/exports/${id}/file`, {
    headers: { cookie: `__Host-gmshield-session=${SESSION}.4102444800`, ...headers },
  });
}

const params = (id: string = EXPORT) => ({ params: Promise.resolve({ id }) });

/** A ZIP's first bytes, then a pattern. */
function zip(size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(size));
  bytes.set([0x50, 0x4b, 0x03, 0x04]);
  for (let i = 4; i < size; i++) {
    bytes[i] = (i * 7) % 256;
  }
  return bytes;
}

/** "Baixar exportação" (Story 8.6 part B): the relay of `GET /api/v1/account/exports/{id}/file`, as Next.js calls it. */
describe('data export file route', () => {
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

  it('refuses a HEAD (405, Allow: GET) without reaching the backend: a GET in its place would remove the export', async () => {
    backend = await startScripted({});
    vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
    const answer = route.HEAD();
    expect(answer.status).toBe(405);
    expect(answer.headers.get('allow')).toBe('GET');
    expect(backend.calls).toEqual([]);
  });

  it('maps only an export id to the backend path, which is also the link of the card', () => {
    expect(exportFilePath(EXPORT)).toBe(PATH);
    expect(exportFileHref(EXPORT)).toBe(PATH);
    for (const id of ['abc', '..', `${EXPORT}/..`, `${EXPORT}?x=1`, '', 'not-a-uuid']) {
      expect(exportFilePath(id), id).toBeNull();
    }
  });

  it('relays the session as X-Session-Token and the archive back as an attachment, with no other header of either side', async () => {
    backend = await startScripted({
      [`GET ${PATH}`]: {
        status: 200,
        body: 'PK\u0003\u0004',
        contentType: 'application/zip',
        headers: { 'content-disposition': DISPOSITION, 'x-secret': 'never relayed', 'accept-ranges': 'bytes', 'set-cookie': 'a=b' },
      },
    });
    vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
    const output = captureOutput();

    const answer = await route.GET(request(EXPORT, { traceparent: TRACEPARENT, authorization: 'Bearer browser', range: 'bytes=0-1', 'x-session-token': 'forged' }), params());

    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('PK\u0003\u0004');
    expect(answer.headers.get('content-type')).toBe('application/zip');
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
    // The line names the status only, never the archive.
    expect(output.lines()).toContainEqual(expect.objectContaining({ event: 'export_file.relayed', backendStatus: 200 }));
  });

  it('passes the body through as a stream, never buffered', async () => {
    const file = zip(300_000);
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
    const backendBody = new Response(stream, { status: 200, headers: { 'Content-Type': 'application/zip', 'Content-Length': String(file.length), 'Content-Disposition': DISPOSITION } });
    const fake = vi.fn(async () => backendBody);
    vi.stubEnv('GMSHIELD_BACKEND_URL', 'http://backend.invalid:8080');
    captureOutput();

    const answer = await relayDataExport({ headers: new Headers(), signal: new AbortController().signal, sessionCookie: `${SESSION}.4102444800` }, EXPORT, { fetch: fake as unknown as typeof fetch });

    // The relay answered before reading the archive: the backend's stream is the answer's body, read only by its reader.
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

  it('sends any type but a ZIP as an octet stream, and passes on only an ASCII attachment', () => {
    const headers = (type: string, disposition: string | null = DISPOSITION) =>
      new Headers({ 'content-type': type, ...(disposition === null ? {} : { 'content-disposition': disposition }) });
    expect(exportFileHeaders(headers('application/zip'), true).get('content-type')).toBe('application/zip');
    expect(exportFileHeaders(headers('text/html'), true).get('content-type')).toBe('application/octet-stream');
    expect(exportFileHeaders(headers('application/zip'), false).get('content-type')).toBe('application/problem+json');
    expect(exportFileHeaders(headers('application/zip', 'inline; filename="x.zip"'), true).get('content-disposition')).toBeNull();
    expect(exportFileHeaders(headers('application/zip', 'attachment; filename="xé.zip"'), true).get('content-disposition')).toBeNull();
    expect(exportFileHeaders(headers('application/zip'), false).get('content-disposition')).toBeNull();
    // An archive of several GiB keeps its length.
    expect(exportFileHeaders(new Headers({ 'content-type': 'application/zip', 'content-length': '4294967296' }), true).get('content-length')).toBe('4294967296');
  });

  it("passes the backend's not found (a second download, an expired or another account's export) and the session refusal through", async () => {
    const OTHER = '0190a0b0-0000-7000-8000-000000000999';
    backend = await startScripted({
      [`GET ${PATH}`]: {
        status: 404,
        body: { status: 404, category: 'request', code: 'request.not_found', params: {} },
        contentType: 'application/problem+json',
        headers: { 'content-disposition': DISPOSITION },
      },
      [`GET /api/v1/account/exports/${OTHER}/file`]: {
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

    const signedOut = await route.GET(new NextRequest(`${SITE}/api/v1/account/exports/${OTHER}/file`), params(OTHER));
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
    expect(output.lines()).toContainEqual(expect.objectContaining({ level: 'WARN', event: 'export_file.backend_unreachable' }));
  });
});
