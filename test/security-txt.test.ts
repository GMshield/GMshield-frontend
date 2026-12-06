import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET } from '@/app/.well-known/security.txt/route';
import { isPublicHostName, securityTxt } from '@/server/security-txt';

const BUILT_AT = '2026-12-06T10:20:30.456Z';

function fields(text: string): Map<string, string> {
  return new Map(text.trimEnd().split('\n').map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]));
}

describe('GET /.well-known/security.txt (RFC 9116, F13)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('answers 200 text with the contact, an Expires 365 days after the build, and the languages', async () => {
    vi.stubEnv('GMSHIELD_BUILT_AT', BUILT_AT);
    vi.stubEnv('GMSHIELD_CONTACT_EMAIL', '');
    vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', '');
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const text = await response.text();
    expect(text).toBe('Contact: mailto:resenhasecretarpg@gmail.com\nExpires: 2027-12-06T10:20:30Z\nPreferred-Languages: en, pt\n');
  });

  it('takes the contact address from GMSHIELD_CONTACT_EMAIL, and the build time, never the request time', async () => {
    vi.stubEnv('GMSHIELD_BUILT_AT', '2026-01-01T00:00:00.000Z');
    // The real reading, with no other setting: the contact address is read on its own.
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', '');
    vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', ' ,a b');
    vi.stubEnv('GMSHIELD_CONTACT_EMAIL', 'security@gmshield.example');
    const map = fields(await GET().text());
    expect(map.get('Contact')).toBe('mailto:security@gmshield.example');
    expect(map.get('Expires')).toBe('2027-01-01T00:00:00Z');
  });

  it('names the canonical address only when the first allowed host is a public host name without a port', async () => {
    vi.stubEnv('GMSHIELD_BUILT_AT', BUILT_AT);
    vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', 'App.GMshield.example,gmshield-frontend:3000,localhost:3000');
    expect(fields(await GET().text()).get('Canonical')).toBe('https://app.gmshield.example/.well-known/security.txt');
    for (const value of ['gmshield-frontend:3000,app.gmshield.example', 'localhost:3000', 'app.gmshield.example:8443', '192.168.15.2', 'localhost', 'a b']) {
      vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', value);
      expect(fields(await GET().text()).has('Canonical'), value).toBe(false);
    }
  });

  it('serves no file without a build time', async () => {
    vi.stubEnv('GMSHIELD_BUILT_AT', '');
    const response = GET();
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('Contact');
  });

  it('tells public host names from internal ones', () => {
    expect(isPublicHostName('app.gmshield.example')).toBe(true);
    for (const host of ['localhost', 'gmshield-frontend', 'app.gmshield.example:443', '10.0.0.1']) {
      expect(isPublicHostName(host), host).toBe(false);
    }
    expect(securityTxt({ contactEmail: 'a@b.example', builtAt: new Date(BUILT_AT), allowedHosts: null })).not.toContain('Canonical');
  });
});
