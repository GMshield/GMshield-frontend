import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The service's user cannot read a file of mode 000, but the test stage runs as root, which can: opening a path listed in
// `refuseOpen` throws EACCES as it would for that user.
const refuseOpen = vi.hoisted(() => new Set<string>());
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  const openSync = ((path: string, ...rest: unknown[]) => {
    if (refuseOpen.has(String(path))) {
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    }
    return (fs.openSync as (...args: unknown[]) => number)(path, ...rest);
  }) as typeof fs.openSync;
  return { ...fs, default: { ...fs, openSync }, openSync };
});

import {
  FILE_SECRETS,
  FRONTEND_CREDENTIAL,
  MAX_SECRET_FILE_BYTES,
  SECRETS_DIR,
  SettingsRefused,
  checkSettings,
  currentSettings,
  secretFilesFrom,
  withSecretFiles,
} from '@/server/settings';
import { REFUSED_EXIT_STATUS, checkStartup } from '@/server/startup';

import { captureOutput } from './support/capture';

const CREDENTIAL = 'c0ffee'.repeat(10) + 'beef';
const BACKEND = { GMSHIELD_BACKEND_URL: 'http://backend:8080' };

function refusal(read: () => unknown): SettingsRefused {
  try {
    read();
  } catch (error) {
    if (error instanceof SettingsRefused) {
      return error;
    }
    throw error;
  }
  throw new Error('expected a refusal');
}

/** F17 part A: the frontend's secret as a file in the secrets folder, against the spec's I/O matrix. */
describe('secret files', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'gmshield-secrets-'));
  });

  afterEach(() => {
    refuseOpen.clear();
    rmSync(folder, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function write(name: string, content: string | Buffer): string {
    const path = join(folder, name);
    writeFileSync(path, content);
    return path;
  }

  it('reads only the frontend credential, from /run/gmshield/secrets', () => {
    expect(SECRETS_DIR).toBe('/run/gmshield/secrets');
    expect(FILE_SECRETS).toEqual([FRONTEND_CREDENTIAL]);
  });

  it('changes nothing without the folder', () => {
    const environment = { ...BACKEND, GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL };
    expect(secretFilesFrom(environment, join(folder, 'absent'))).toEqual({});
    expect(withSecretFiles(environment, join(folder, 'absent'))).toEqual(environment);
  });

  it('starts with the credential from a file as if from the environment, and ignores any other file', () => {
    write(FRONTEND_CREDENTIAL, `${CREDENTIAL}\n`);
    write('OTHER', 'ignored');
    write('GMSHIELD_BACKEND_URL', 'http://elsewhere:8080');

    const settings = checkSettings(withSecretFiles(BACKEND, folder));

    expect(settings).toEqual(checkSettings({ ...BACKEND, GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL }));
    expect(settings.backendUrl).toBe('http://backend:8080');
  });

  it.each([
    ['key\n', 'key'],
    ['key\r\n', 'key'],
    ['key', 'key'],
    ['key\n\n', 'key\n'],
    [' key \n', ' key '],
    ['key\r', 'key\r'],
  ])('removes one trailing line end and nothing else (%j)', (content, value) => {
    write(FRONTEND_CREDENTIAL, content);
    expect(secretFilesFrom({}, folder)).toEqual({ [FRONTEND_CREDENTIAL]: value });
  });

  it('checks and trims a value from a file as one from the environment', () => {
    write(FRONTEND_CREDENTIAL, `  ${CREDENTIAL} \n`);
    expect(checkSettings(withSecretFiles(BACKEND, folder)).frontendCredential).toBe(CREDENTIAL);
    write(FRONTEND_CREDENTIAL, 'too-short-never-printed\r\n');
    const refused = refusal(() => checkSettings(withSecretFiles(BACKEND, folder)));
    expect([refused.reason, refused.settings]).toEqual(['setting.invalid', [FRONTEND_CREDENTIAL]]);
    expect(refused.message).not.toContain('never-printed');
  });

  it('refuses a name both in the environment and in a file, naming it without a value', () => {
    write(FRONTEND_CREDENTIAL, 'file-value-never-printed');
    const refused = refusal(() => secretFilesFrom({ ...BACKEND, GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL }, folder));
    expect([refused.reason, refused.settings]).toEqual(['setting.environment_and_file', [FRONTEND_CREDENTIAL]]);
    expect(refused.message).not.toContain('never-printed');
    expect(refused.message).not.toContain(CREDENTIAL);
  });

  it('counts a blank file as unset: no conflict beside a set variable', () => {
    write(FRONTEND_CREDENTIAL, ' \t \n');
    expect(secretFilesFrom({ GMSHIELD_FRONTEND_CREDENTIAL: CREDENTIAL }, folder)).toEqual({});
  });

  it('keeps a leading byte-order mark, as the backend and the worker do', () => {
    write(FRONTEND_CREDENTIAL, `\uFEFF${CREDENTIAL}\n`);
    expect(secretFilesFrom({}, folder)[FRONTEND_CREDENTIAL]).toBe(`\uFEFF${CREDENTIAL}`);
  });

  it('takes the file beside a blank variable', () => {
    write(FRONTEND_CREDENTIAL, CREDENTIAL);
    expect(withSecretFiles({ GMSHIELD_FRONTEND_CREDENTIAL: ' ' }, folder)[FRONTEND_CREDENTIAL]).toBe(CREDENTIAL);
  });

  it('counts an empty file as unset: refused as missing', () => {
    write(FRONTEND_CREDENTIAL, '');
    expect(secretFilesFrom({}, folder)).toEqual({});
    write(FRONTEND_CREDENTIAL, '\n');
    expect(secretFilesFrom({}, folder)).toEqual({});
    const refused = refusal(() => checkSettings(withSecretFiles(BACKEND, folder)));
    expect([refused.reason, refused.settings]).toEqual(['setting.missing', [FRONTEND_CREDENTIAL]]);
  });

  it('refuses a directory under the name', () => {
    mkdirSync(join(folder, FRONTEND_CREDENTIAL));
    const refused = refusal(() => secretFilesFrom({}, folder));
    expect([refused.reason, refused.settings]).toEqual(['setting.file_unusable', [FRONTEND_CREDENTIAL]]);
  });

  it('refuses a file that cannot be read', () => {
    refuseOpen.add(write(FRONTEND_CREDENTIAL, CREDENTIAL));
    const refused = refusal(() => secretFilesFrom({}, folder));
    expect([refused.reason, refused.settings]).toEqual(['setting.file_unusable', [FRONTEND_CREDENTIAL]]);
  });

  it('refuses a link to nothing and reads a link to a file', () => {
    const target = write('elsewhere', `${CREDENTIAL}\n`);
    symlinkSync(target, join(folder, FRONTEND_CREDENTIAL));
    expect(secretFilesFrom({}, folder)).toEqual({ [FRONTEND_CREDENTIAL]: CREDENTIAL });
    rmSync(target);
    const refused = refusal(() => secretFilesFrom({}, folder));
    expect([refused.reason, refused.settings]).toEqual(['setting.file_unusable', [FRONTEND_CREDENTIAL]]);
  });

  it('refuses a file over 64 KiB and reads one of exactly 64 KiB', () => {
    write(FRONTEND_CREDENTIAL, 'a'.repeat(MAX_SECRET_FILE_BYTES));
    expect(secretFilesFrom({}, folder)[FRONTEND_CREDENTIAL]).toHaveLength(MAX_SECRET_FILE_BYTES);
    write(FRONTEND_CREDENTIAL, 'a'.repeat(MAX_SECRET_FILE_BYTES + 1));
    const refused = refusal(() => secretFilesFrom({}, folder));
    expect([refused.reason, refused.settings]).toEqual(['setting.file_unusable', [FRONTEND_CREDENTIAL]]);
  });

  it('refuses a file that is not UTF-8', () => {
    write(FRONTEND_CREDENTIAL, Buffer.from([0x6b, 0xff, 0x79]));
    expect(refusal(() => secretFilesFrom({}, folder)).settings).toEqual([FRONTEND_CREDENTIAL]);
  });

  it('refuses test mode beside a secret file, as beside the variable', () => {
    write(FRONTEND_CREDENTIAL, 'value-never-printed');
    const refused = refusal(() => checkSettings(withSecretFiles({ GMSHIELD_MODE: 'test' }, folder)));
    expect([refused.reason, refused.settings]).toEqual(['mode.test_with_production_secret', ['GMSHIELD_MODE', FRONTEND_CREDENTIAL]]);
  });

  it('gives the request-time settings the credential from a file, never writing it into process.env or a child', () => {
    write(FRONTEND_CREDENTIAL, `${CREDENTIAL}\n`);
    vi.stubEnv('GMSHIELD_MODE', '');
    vi.stubEnv('GMSHIELD_BACKEND_URL', BACKEND.GMSHIELD_BACKEND_URL);
    vi.stubEnv(FRONTEND_CREDENTIAL, undefined);
    try {
      expect(currentSettings(folder).frontendCredential).toBe(CREDENTIAL);
      expect(currentSettings(folder).frontendCredential).toBe(CREDENTIAL); // read once, kept
      expect(process.env[FRONTEND_CREDENTIAL]).toBeUndefined();
      expect(Object.values(process.env)).not.toContain(CREDENTIAL);
    } finally {
      vi.unstubAllEnvs();
    }
    const child = spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(process.env))'], { encoding: 'utf8' });
    const inherited = JSON.parse(child.stdout) as Record<string, string>;
    expect(inherited[FRONTEND_CREDENTIAL]).toBeUndefined();
    expect(Object.values(inherited)).not.toContain(CREDENTIAL);
  });

  it('starts from the secret files, and refuses a start they do not allow naming the setting only', () => {
    const output = captureOutput();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    write(FRONTEND_CREDENTIAL, `${CREDENTIAL}\n`);
    checkStartup(BACKEND, folder);
    expect(exit).not.toHaveBeenCalled();
    expect(output.lines()[0]).toMatchObject({ event: 'startup.checked', testMode: false });

    checkStartup({ ...BACKEND, GMSHIELD_FRONTEND_CREDENTIAL: 'environment-value-never-printed' }, folder);
    expect(exit).toHaveBeenCalledWith(REFUSED_EXIT_STATUS);
    expect(output.lines()[1]).toMatchObject({
      event: 'startup.refused',
      reason: 'setting.environment_and_file',
      settings: [FRONTEND_CREDENTIAL],
    });
    expect(output.raw()).not.toContain(CREDENTIAL);
    expect(output.raw()).not.toContain('never-printed');
    expect(output.raw()).not.toContain(folder);
  });
});
