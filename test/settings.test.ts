import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_CONTACT_EMAIL,
  RESERVED_HEADERS,
  SettingsRefused,
  TEST_MODE_BACKEND_URL,
  TEST_MODE_FRONTEND_CREDENTIAL,
  allowedHosts,
  checkSettings,
  contactEmail,
  enforcedHosts,
} from '@/server/settings';
import { FORWARDED_HEADERS } from '@/server/backend/client';
import { REFUSED_EXIT_STATUS, checkStartup } from '@/server/startup';

import { captureOutput } from './support/capture';

const SECRET_LOOKING = 'http://user:hunter2@backend.internal:8080';
const CREDENTIAL = 'c0ffee'.repeat(10) + 'beef';
const PRODUCTION = { GMSHIELD_BACKEND_URL: 'http://backend:8080', GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL };

function refusal(environment: Record<string, string | undefined>): SettingsRefused {
  try {
    checkSettings(environment);
  } catch (error) {
    if (error instanceof SettingsRefused) {
      return error;
    }
    throw error;
  }
  throw new Error('expected a refusal');
}

describe('settings', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the backend address and the service credential', () => {
    expect(checkSettings({ ...PRODUCTION, GMSHIELD_BACKEND_URL: 'http://backend:8080/' })).toEqual({
      testMode: false,
      backendUrl: 'http://backend:8080',
      frontendCredential: CREDENTIAL,
      contactEmail: DEFAULT_CONTACT_EMAIL,
      clientAddressHeader: null,
    });
  });

  it('reads the contact address of a blocked account (Story 8.2), resenhasecretarpg@gmail.com by default', () => {
    expect(DEFAULT_CONTACT_EMAIL).toBe('resenhasecretarpg@gmail.com');
    expect(checkSettings({ ...PRODUCTION, GMSHIELD_CONTACT_EMAIL: ' ' }).contactEmail).toBe(DEFAULT_CONTACT_EMAIL);
    expect(checkSettings({ ...PRODUCTION, GMSHIELD_CONTACT_EMAIL: ' suporte@gmshield.example ' }).contactEmail).toBe('suporte@gmshield.example');
    expect(checkSettings({ GMSHIELD_MODE: 'test', GMSHIELD_CONTACT_EMAIL: 'a.b+c@x-y.example.org' }).contactEmail).toBe('a.b+c@x-y.example.org');
    // Anything a mailto: link would read as more than one address, a header or a query is refused.
    for (const value of ['suporte', 'a@b', 'a b@example.test', 'a@example.test,b@example.test', 'a@example.test?subject=x', 'a@example.test&cc=b',
      '"a"@example.test', 'a@exa mple.test', 'ação@example.test']) {
      const refused = refusal({ ...PRODUCTION, GMSHIELD_CONTACT_EMAIL: value });
      expect(refused.reason, value).toBe('setting.invalid');
      expect(refused.settings).toEqual(['GMSHIELD_CONTACT_EMAIL']);
    }
  });

  it('reads the header that holds the visitor\'s address (Story 8.5), in lower case, none by default', () => {
    expect(checkSettings({ ...PRODUCTION, GMSHIELD_CLIENT_ADDRESS_HEADER: ' ' }).clientAddressHeader).toBeNull();
    expect(checkSettings({ ...PRODUCTION, GMSHIELD_CLIENT_ADDRESS_HEADER: ' CF-Connecting-IP ' }).clientAddressHeader).toBe('cf-connecting-ip');
    expect(checkSettings({ GMSHIELD_MODE: 'test', GMSHIELD_CLIENT_ADDRESS_HEADER: 'x-real-ip' }).clientAddressHeader).toBe('x-real-ip');
    // Never a header the frontend forwards or sets itself, nor one that is not a plain header name.
    for (const name of ['accept', 'Accept-Language', 'content-type', 'traceparent', 'x-session-token', 'authorization', 'X-Client-Address',
      'cookie', 'host', 'cf connecting ip', 'cf_connecting_ip', 'x-real-ip:', '-x', 'x-', 'a'.repeat(65), 'ação']) {
      const refused = refusal({ ...PRODUCTION, GMSHIELD_CLIENT_ADDRESS_HEADER: name });
      expect(refused.reason, name).toBe('setting.invalid');
      expect(refused.settings).toEqual(['GMSHIELD_CLIENT_ADDRESS_HEADER']);
    }
    expect(RESERVED_HEADERS).toEqual(expect.arrayContaining([...FORWARDED_HEADERS, 'authorization', 'x-client-address']));
  });

  it('reads the hosts the frontend answers (F13): in lower case and in order, every host when unset', () => {
    expect(allowedHosts({ GMSHIELD_ALLOWED_HOSTS: ' ' })).toBeNull();
    expect(allowedHosts({ GMSHIELD_ALLOWED_HOSTS: 'App.GMshield.example, gmshield-frontend:3000,localhost:3000' }))
      .toEqual(['app.gmshield.example', 'gmshield-frontend:3000', 'localhost:3000']);
    expect(allowedHosts({ GMSHIELD_ALLOWED_HOSTS: '127.0.0.1:65535' })).toEqual(['127.0.0.1:65535']);
    expect(checkSettings({ ...PRODUCTION, GMSHIELD_ALLOWED_HOSTS: 'localhost:3000' }).testMode).toBe(false);
    // Test mode checks it too, but does not enforce it.
    expect(checkSettings({ GMSHIELD_MODE: 'test', GMSHIELD_ALLOWED_HOSTS: 'app:3000' }).testMode).toBe(true);
    expect(enforcedHosts({ GMSHIELD_MODE: 'test', GMSHIELD_ALLOWED_HOSTS: 'app:3000' })).toBeNull();
    expect(enforcedHosts({ GMSHIELD_ALLOWED_HOSTS: 'app:3000' })).toEqual(['app:3000']);
    expect(enforcedHosts({})).toBeNull();
  });

  it('refuses a malformed host entry, naming the setting and never its value', () => {
    for (const value of [' ,a b', 'a b', 'app.example,', ',app.example', 'app.example,,x', 'https://app.example', 'app.example/', 'app.example:0',
      'app.example:65536', 'app.example:', 'app:03000', 'app:00080', ':3000', 'app_example', '-app.example', 'app-.example', 'app..example', 'secret-host.example:3000:1',
      '[::1]:3000', 'ação.example', `${'a'.repeat(64)}.example`]) {
      const refused = refusal({ ...PRODUCTION, GMSHIELD_ALLOWED_HOSTS: value });
      expect(refused.reason, value).toBe('setting.invalid');
      expect(refused.settings).toEqual(['GMSHIELD_ALLOWED_HOSTS']);
      expect(refused.message).not.toContain('secret-host');
    }
    // Read by a request all the same, a malformed value refuses every host, never an error.
    expect(enforcedHosts({ GMSHIELD_ALLOWED_HOSTS: ' ,a b' })).toEqual([]);
    expect(allowedHosts({ GMSHIELD_ALLOWED_HOSTS: 'app:03000' })).toEqual([]);
  });

  it('reads the contact address on its own: another malformed setting does not change it (F13)', () => {
    vi.stubEnv('GMSHIELD_CONTACT_EMAIL', 'security@gmshield.example');
    vi.stubEnv('GMSHIELD_ALLOWED_HOSTS', ' ,a b');
    vi.stubEnv('GMSHIELD_BACKEND_URL', '');
    expect(contactEmail()).toBe('security@gmshield.example');
    vi.stubEnv('GMSHIELD_CONTACT_EMAIL', 'not an address');
    expect(contactEmail()).toBe(DEFAULT_CONTACT_EMAIL);
    vi.unstubAllEnvs();
  });

  it('refuses a start outside test mode without GMSHIELD_BACKEND_URL or GMSHIELD_FRONTEND_CREDENTIAL, naming them', () => {
    for (const environment of [{ GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL }, { ...PRODUCTION, GMSHIELD_BACKEND_URL: '' }, { ...PRODUCTION, GMSHIELD_BACKEND_URL: '  ' }]) {
      const refused = refusal(environment);
      expect(refused.reason).toBe('setting.missing');
      expect(refused.settings).toEqual(['GMSHIELD_BACKEND_URL']);
    }
    for (const environment of [{ GMSHIELD_BACKEND_URL: 'http://backend:8080' }, { ...PRODUCTION, GMSHIELD_FRONTEND_CREDENTIAL: ' ' }]) {
      const refused = refusal(environment);
      expect(refused.reason).toBe('setting.missing');
      expect(refused.settings).toEqual(['GMSHIELD_FRONTEND_CREDENTIAL']);
    }
    expect(refusal({}).settings).toEqual(['GMSHIELD_BACKEND_URL', 'GMSHIELD_FRONTEND_CREDENTIAL']);
  });

  it('refuses a service credential that is short or cannot be a header, without printing it', () => {
    for (const value of ['short', 'a'.repeat(31), `has space ${'a'.repeat(32)}`, `line\nbreak${'a'.repeat(32)}`, 'a'.repeat(513), `ação${'a'.repeat(32)}`]) {
      const refused = refusal({ ...PRODUCTION, GMSHIELD_FRONTEND_CREDENTIAL: value });
      expect(refused.reason, value).toBe('setting.invalid');
      expect(refused.settings).toEqual(['GMSHIELD_FRONTEND_CREDENTIAL']);
      expect(refused.message).not.toContain(value);
    }
  });

  it('refuses the public test-mode credential outside test mode, naming only the setting', () => {
    const refused = refusal({ ...PRODUCTION, GMSHIELD_FRONTEND_CREDENTIAL: TEST_MODE_FRONTEND_CREDENTIAL });
    expect(refused.reason).toBe('setting.invalid');
    expect(refused.settings).toEqual(['GMSHIELD_FRONTEND_CREDENTIAL']);
    expect(refused.message).not.toContain(TEST_MODE_FRONTEND_CREDENTIAL);
  });

  it('in test mode, uses the fixed public credential and refuses a real one beside it', () => {
    expect(checkSettings({ GMSHIELD_MODE: 'test' }).frontendCredential).toBe(TEST_MODE_FRONTEND_CREDENTIAL);
    expect(TEST_MODE_FRONTEND_CREDENTIAL).toBe('gmshield-test-mode-frontend-credential-not-a-secret');
    const refused = refusal({ GMSHIELD_MODE: 'test', GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL });
    expect(refused.reason).toBe('mode.test_with_production_secret');
    expect(refused.settings).toEqual(['GMSHIELD_MODE', 'GMSHIELD_FRONTEND_CREDENTIAL']);
    expect(refused.message).not.toContain(CREDENTIAL);
  });

  it('refuses an address that is not http or https, without printing it', () => {
    for (const value of ['backend:8080', 'ftp://backend', SECRET_LOOKING]) {
      const refused = refusal({ ...PRODUCTION, GMSHIELD_BACKEND_URL: value });
      expect(refused.reason).toBe('setting.invalid');
      expect(refused.message).not.toContain(value);
      expect(refused.message).toContain('GMSHIELD_BACKEND_URL');
    }
  });

  it('uses the stand-in backend in test mode unless an address is set', () => {
    expect(checkSettings({ GMSHIELD_MODE: 'test' })).toEqual({
      testMode: true,
      backendUrl: TEST_MODE_BACKEND_URL,
      frontendCredential: TEST_MODE_FRONTEND_CREDENTIAL,
      contactEmail: DEFAULT_CONTACT_EMAIL,
      clientAddressHeader: null,
    });
    expect(checkSettings({ GMSHIELD_MODE: 'test', GMSHIELD_BACKEND_URL: 'http://other:9000' }).backendUrl).toBe('http://other:9000');
  });

  it('refuses an unknown mode', () => {
    const refused = refusal({ GMSHIELD_MODE: 'production', GMSHIELD_BACKEND_URL: 'http://backend:8080' });
    expect(refused.reason).toBe('mode.unknown');
    expect(refused.settings).toEqual(['GMSHIELD_MODE']);
  });
});

describe('start-up check (Missing setting)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exits non-zero, naming the setting and printing no value', () => {
    const output = captureOutput();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    checkStartup({ GMSHIELD_BACKEND_URL: '', GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL });
    expect(exit).toHaveBeenCalledWith(REFUSED_EXIT_STATUS);
    expect(REFUSED_EXIT_STATUS).not.toBe(0);
    const [line] = output.lines();
    expect(line).toMatchObject({ level: 'ERROR', unit: 'server.startup', event: 'startup.refused', reason: 'setting.missing', settings: ['GMSHIELD_BACKEND_URL'] });
  });

  it('prints no value of a refused setting', () => {
    const output = captureOutput();
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    checkStartup({ GMSHIELD_BACKEND_URL: SECRET_LOOKING, GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL });
    expect(output.raw()).toContain('GMSHIELD_BACKEND_URL');
    expect(output.raw()).not.toContain('hunter2');
    expect(output.raw()).not.toContain(CREDENTIAL);
  });

  it('refuses the start with a malformed GMSHIELD_ALLOWED_HOSTS, naming the setting and printing no value (F13)', () => {
    const output = captureOutput();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    checkStartup({ ...PRODUCTION, GMSHIELD_ALLOWED_HOSTS: ' ,a b' });
    expect(exit).toHaveBeenCalledWith(REFUSED_EXIT_STATUS);
    expect(output.lines()[0]).toMatchObject({ event: 'startup.refused', reason: 'setting.invalid', settings: ['GMSHIELD_ALLOWED_HOSTS'] });
    expect(output.raw()).not.toContain('a b');
  });

  it('lets a valid start through', () => {
    const output = captureOutput();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    checkStartup(PRODUCTION);
    expect(exit).not.toHaveBeenCalled();
    expect(output.lines()[0]).toMatchObject({ event: 'startup.checked', testMode: false });
  });

  it('runs from the instrumentation hook in the Node.js runtime', async () => {
    captureOutput();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', '');
    const { register } = await import('@/instrumentation');
    await register();
    vi.unstubAllEnvs();
    expect(exit).toHaveBeenCalledWith(REFUSED_EXIT_STATUS);
  });
});
