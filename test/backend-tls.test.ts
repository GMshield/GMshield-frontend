import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { GET } from '@/app/api/health/route';

import { captureOutput } from './support/capture';
import { makeTestCertificate, type TestCertificate } from './support/tls';

const run = promisify(execFile);

/**
 * L9 part A: the backend's address may be https, with a leaf of the private authority. The frontend's code does not
 * change: Node verifies the leaf, and trusts the authority only when NODE_EXTRA_CA_CERTS named its certificate at
 * start, which the pipeline contract sets (`.gmshield/pipeline.toml`; the build context leaves that file out, so the
 * setting itself is proved by the pipeline's runs and by `tests/stack_check.sh` on the server).
 */
describe('an https backend', () => {
  let leaf: TestCertificate;
  let server: Server;
  let url: string;
  let folder: string;
  let requests = 0;

  beforeAll(async () => {
    leaf = makeTestCertificate();
    server = createServer({ key: leaf.key, cert: leaf.certificate }, (_request, response) => {
      requests += 1;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ version: '1.90.0' }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
    folder = await mkdtemp(join(tmpdir(), 'gmshield-frontend-tls-'));
    await writeFile(join(folder, 'ca.crt'), leaf.certificate);
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(folder, { recursive: true, force: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** The same call the frontend makes, in a Node process of its own: the setting is read once, at start. */
  async function versionFrom(extraCaCerts: string | undefined): Promise<string> {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.NODE_EXTRA_CA_CERTS;
    if (extraCaCerts !== undefined) {
      env.NODE_EXTRA_CA_CERTS = extraCaCerts;
    }
    const script =
      'fetch(process.argv[1] + "/api/v1/version").then((r) => r.json()).then(' +
      '(body) => console.log("version " + body.version), (error) => console.log("failed " + (error.cause?.code ?? error.name)))';
    const { stdout } = await run(process.execPath, ['-e', script, url], { env, timeout: 8_000 });
    return stdout.trim();
  }

  it('the test certificate is one a client can check: for this address, valid now', () => {
    const certificate = new X509Certificate(leaf.certificate);
    expect(certificate.subjectAltName).toBe('DNS:localhost, IP Address:127.0.0.1');
    expect(certificate.checkIP('127.0.0.1')).toBe('127.0.0.1');
    expect(certificate.verify(certificate.publicKey)).toBe(true);
    expect(Date.parse(certificate.validFrom)).toBeLessThan(Date.now());
    expect(Date.parse(certificate.validTo)).toBeGreaterThan(Date.now());
  });

  it('Without trust: /api/health is 503, logged by the certificate error only, and nothing reaches the backend', async () => {
    const output = captureOutput();
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', url);
    vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', 'configured-service-credential-0123456789');
    const before = requests;

    const response = await GET(new Request('http://frontend:3000/api/health'));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'DOWN' });
    const [line] = output.lines();
    expect(line).toMatchObject({ event: 'health.backend_unreachable' });
    expect(String(line!.errorType)).toMatch(/SELF_SIGNED|UNABLE_TO_VERIFY/);
    expect(Object.keys(line!).sort()).toEqual(['errorType', 'event', 'level', 'timestamp', 'traceId', 'unit']);
    // The credential is sent after the handshake only: a backend that is not trusted never sees it.
    expect(requests).toBe(before);
  });

  it('With NODE_EXTRA_CA_CERTS naming the authority the call succeeds; without it, or with another one, it fails', async () => {
    expect(await versionFrom(join(folder, 'ca.crt'))).toBe('version 1.90.0');

    expect(await versionFrom(undefined)).toMatch(/^failed .*(SELF_SIGNED|UNABLE_TO_VERIFY)/);
    await writeFile(join(folder, 'other.crt'), makeTestCertificate('another-authority').certificate);
    expect(await versionFrom(join(folder, 'other.crt'))).toMatch(/^failed .*(SELF_SIGNED|UNABLE_TO_VERIFY)/);
  });
});
